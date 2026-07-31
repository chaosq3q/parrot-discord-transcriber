from __future__ import annotations

import asyncio
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Callable

from ..config import Settings


@dataclass
class GuildInfo:
    id: str
    name: str


@dataclass
class ChannelInfo:
    id: str
    name: str
    member_count: int


@dataclass
class VoiceMemberInfo:
    id: str
    username: str
    display_name: str
    avatar_url: str | None
    bot: bool
    muted: bool
    deafened: bool
    speaking: bool


class DiscordAdapter:
    """Isolates the alpha voice-receive dependency from the application core."""

    def __init__(
        self,
        settings: Settings,
        on_pcm: Callable[[str, str, str, str | None, bytes], None],
    ):
        self.settings = settings
        self.on_pcm = on_pcm
        self.client = None
        self.voice_client = None
        self.ready = asyncio.Event()
        self.last_error: str | None = None
        self.packets_received = 0
        self.unmapped_packets = 0
        self.pcm_bytes_received = 0
        self.speaking_events = 0
        self.decode_errors = 0
        self.dave_decrypt_errors = 0
        self.pipeline_errors = 0
        self.last_audio_at: datetime | None = None
        self.last_audio_by_user: dict[str, datetime] = {}

    async def start(self) -> None:
        if not self.settings.discord_token:
            raise RuntimeError("PARROT_DISCORD_TOKEN is missing")
        import discord

        intents = discord.Intents.none()
        intents.guilds = True
        intents.voice_states = True
        self.client = discord.Client(intents=intents)

        @self.client.event
        async def on_ready():
            self.ready.set()

        token = self.settings.discord_token.get_secret_value()
        asyncio.create_task(self.client.start(token), name="discord-client")
        await asyncio.wait_for(self.ready.wait(), timeout=30)

    async def close(self) -> None:
        if self.voice_client:
            self.voice_client.stop_listening()
            await self.voice_client.disconnect(force=True)
            self.voice_client = None
        if self.client:
            await self.client.close()

    def guilds(self) -> list[GuildInfo]:
        if not self.client:
            return []
        return [GuildInfo(str(guild.id), guild.name) for guild in self.client.guilds]

    def channels(self, guild_id: str) -> list[ChannelInfo]:
        if not self.client:
            return []
        guild = self.client.get_guild(int(guild_id))
        if not guild:
            return []
        return [
            ChannelInfo(str(channel.id), channel.name, len(channel.members))
            for channel in guild.voice_channels
            if channel.permissions_for(guild.me).connect
        ]

    async def join(self, guild_id: str, channel_id: str) -> None:
        import discord
        import davey
        from discord.ext import voice_recv

        guild = self.client.get_guild(int(guild_id))
        channel = guild.get_channel(int(channel_id)) if guild else None
        if channel is None:
            raise LookupError("Voice channel not found")
        self.voice_client = await channel.connect(
            cls=voice_recv.VoiceRecvClient, self_deaf=False, self_mute=True
        )
        adapter = self
        decoders: dict[int, discord.opus.Decoder] = {}

        class Sink(voice_recv.AudioSink):
            def __init__(self) -> None:
                super().__init__()

            def wants_opus(self) -> bool:
                # discord-ext-voice-recv does not currently pass Discord.py's
                # DAVE layer through its PCM decoder. Decode inside the adapter
                # so encrypted packets cannot terminate the reader thread.
                return True

            def write(self, user, data) -> None:
                adapter.packets_received += 1
                adapter.last_audio_at = datetime.now(timezone.utc)
                if user is None:
                    adapter.unmapped_packets += 1
                    return
                opus = data.opus
                if not opus:
                    return
                connection = self.voice_client._connection if self.voice_client else None
                dave_session = connection.dave_session if connection else None
                if dave_session and dave_session.ready:
                    try:
                        opus = dave_session.decrypt(user.id, davey.MediaType.audio, opus)
                    except Exception as exc:
                        adapter.dave_decrypt_errors += 1
                        adapter.last_error = f"DAVE decrypt skipped: {type(exc).__name__}: {exc}"
                        return
                try:
                    decoder = decoders.setdefault(user.id, discord.opus.Decoder())
                    pcm = decoder.decode(opus, fec=False)
                except Exception as exc:
                    adapter.decode_errors += 1
                    adapter.last_error = f"Opus packet skipped: {type(exc).__name__}: {exc}"
                    decoders.pop(user.id, None)
                    return
                adapter.pcm_bytes_received += len(pcm)
                adapter.last_audio_by_user[str(user.id)] = datetime.now(timezone.utc)
                try:
                    adapter.on_pcm(
                        str(user.id),
                        user.name,
                        user.display_name,
                        user.display_avatar.url if user.display_avatar else None,
                        pcm,
                    )
                except Exception as exc:
                    adapter.pipeline_errors += 1
                    adapter.last_error = (
                        f"Audio pipeline packet skipped: {type(exc).__name__}: {exc}"
                    )

            @voice_recv.AudioSink.listener()
            def on_voice_member_speaking_start(self, _member) -> None:
                adapter.speaking_events += 1

            def cleanup(self) -> None:
                pass

        def reader_finished(error) -> None:
            if error:
                adapter.last_error = f"{type(error).__name__}: {error}"

        self.voice_client.listen(Sink(), after=reader_finished)

    async def leave(self) -> None:
        if self.voice_client:
            self.voice_client.stop_listening()
            await self.voice_client.disconnect(force=True)
            self.voice_client = None
        self.last_audio_by_user.clear()

    def voice_members(self) -> list[VoiceMemberInfo]:
        if not self.voice_client or not self.voice_client.channel:
            return []
        now = datetime.now(timezone.utc)
        members = []
        for member in self.voice_client.channel.members:
            voice = member.voice
            last_audio = self.last_audio_by_user.get(str(member.id))
            members.append(
                VoiceMemberInfo(
                    id=str(member.id),
                    username=member.name,
                    display_name=member.display_name,
                    avatar_url=(
                        member.display_avatar.url if member.display_avatar else None
                    ),
                    bot=member.bot,
                    muted=bool(
                        voice
                        and (voice.mute or voice.self_mute or voice.deaf or voice.self_deaf)
                    ),
                    deafened=bool(voice and (voice.deaf or voice.self_deaf)),
                    speaking=bool(
                        last_audio and (now - last_audio).total_seconds() < 1.25
                    ),
                )
            )
        return members

    def receive_status(self) -> dict:
        return {
            "connected": bool(self.voice_client and self.voice_client.is_connected()),
            "listening": bool(self.voice_client and self.voice_client.is_listening()),
            "packets_received": self.packets_received,
            "unmapped_packets": self.unmapped_packets,
            "pcm_bytes_received": self.pcm_bytes_received,
            "speaking_events": self.speaking_events,
            "decode_errors": self.decode_errors,
            "dave_decrypt_errors": self.dave_decrypt_errors,
            "pipeline_errors": self.pipeline_errors,
            "last_audio_at": self.last_audio_at.isoformat() if self.last_audio_at else None,
            "last_error": self.last_error,
        }
