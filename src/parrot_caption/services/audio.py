from __future__ import annotations

import audioop
import threading
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Callable


@dataclass
class AudioSegment:
    discord_user_id: str
    started_at: datetime
    ended_at: datetime
    pcm_16khz_mono: bytes
    provisional: bool = False
    translate_checkpoint: bool = False


@dataclass
class SpeakerBuffer:
    started_at: datetime | None = None
    last_voice_at: datetime | None = None
    pcm: bytearray = field(default_factory=bytearray)
    last_provisional_ms: int = 0
    voiced_ms: int = 0
    streamed_bytes: int = 0


class PerUserSegmenter:
    """Small deterministic segmenter; Silero can replace `is_voice` without changing callers."""

    def __init__(
        self,
        on_segment: Callable[[AudioSegment], None],
        min_segment_ms: int = 500,
        translation_silence_ms: int = 3_000,
        end_silence_ms: int = 800,
        max_segment_ms: int = 12_000,
        provisional_interval_ms: int = 1_500,
        rms_threshold: int = 350,
        on_frame: Callable[[AudioSegment], None] | None = None,
    ) -> None:
        self.on_segment = on_segment
        self.on_frame = on_frame
        self.min_segment_ms = min_segment_ms
        self.translation_silence_ms = translation_silence_ms
        self.end_silence_ms = end_silence_ms
        self.max_segment_ms = max_segment_ms
        self.provisional_interval_ms = provisional_interval_ms
        self.rms_threshold = rms_threshold
        self.buffers: dict[str, SpeakerBuffer] = {}
        self._lock = threading.RLock()

    @staticmethod
    def to_whisper_pcm(pcm_48k_stereo: bytes) -> bytes:
        mono = audioop.tomono(pcm_48k_stereo, 2, 0.5, 0.5)
        converted, _ = audioop.ratecv(mono, 2, 1, 48_000, 16_000, None)
        return converted

    @staticmethod
    def duration_ms(pcm_16k_mono: bytes) -> int:
        return round(len(pcm_16k_mono) / (16_000 * 2) * 1000)

    def feed(self, discord_user_id: str, pcm_48k_stereo: bytes) -> None:
        now = datetime.now(timezone.utc)
        pcm = self.to_whisper_pcm(pcm_48k_stereo)
        with self._lock:
            voice = audioop.rms(pcm, 2) >= self.rms_threshold
            state = self.buffers.get(discord_user_id)
            if state is None:
                if not voice:
                    return
                state = SpeakerBuffer()
                self.buffers[discord_user_id] = state
            if voice and state.started_at is None:
                state.started_at = now
            if state.started_at is None:
                return
            state.pcm.extend(pcm)
            if voice:
                state.voiced_ms += self.duration_ms(pcm)
                state.last_voice_at = now
            if self.on_frame and state.voiced_ms >= self.min_segment_ms:
                self.on_frame(AudioSegment(
                    discord_user_id, state.started_at, state.last_voice_at or now,
                    bytes(state.pcm[state.streamed_bytes:]), provisional=True,
                ))
                state.streamed_bytes = len(state.pcm)
            self._emit_due(discord_user_id, state, now, voice=voice)

    def _emit_due(
        self,
        discord_user_id: str,
        state: SpeakerBuffer,
        now: datetime,
        *,
        voice: bool,
    ) -> None:
        duration = self.duration_ms(state.pcm)
        elapsed = (now - state.started_at).total_seconds() * 1000
        silence = (
            (now - state.last_voice_at).total_seconds() * 1000
            if state.last_voice_at is not None
            else duration
        )
        if (
            voice
            and state.voiced_ms >= self.min_segment_ms
            and duration >= self.provisional_interval_ms
            and duration - state.last_provisional_ms >= self.provisional_interval_ms
        ):
            self.on_segment(
                AudioSegment(
                    discord_user_id,
                    state.started_at,
                    state.last_voice_at or now,
                    bytes(state.pcm),
                    provisional=True,
                )
            )
            state.last_provisional_ms = duration
        should_close = elapsed >= self.max_segment_ms or silence >= self.end_silence_ms
        if should_close:
            if state.voiced_ms >= self.min_segment_ms:
                self.on_segment(
                    AudioSegment(
                        discord_user_id,
                        state.started_at,
                        state.last_voice_at or now,
                        bytes(state.pcm),
                        False,
                    )
                )
            self.buffers.pop(discord_user_id, None)

    def tick(self, now: datetime | None = None) -> None:
        current = now or datetime.now(timezone.utc)
        with self._lock:
            for user_id, state in list(self.buffers.items()):
                if state.started_at is not None:
                    self._emit_due(user_id, state, current, voice=False)

    def flush(self) -> None:
        now = datetime.now(timezone.utc)
        with self._lock:
            for user_id, state in list(self.buffers.items()):
                if state.started_at and state.voiced_ms >= self.min_segment_ms:
                    self.on_segment(
                        AudioSegment(
                            user_id,
                            state.started_at,
                            state.last_voice_at or now,
                            bytes(state.pcm),
                            False,
                        )
                    )
            self.buffers.clear()

    def discard_user(self, discord_user_id: str) -> None:
        """Immediately forget buffered audio for a newly opted-out speaker."""
        with self._lock:
            self.buffers.pop(discord_user_id, None)
