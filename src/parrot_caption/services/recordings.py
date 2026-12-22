from __future__ import annotations

import audioop
import re
import shutil
import subprocess
import wave
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class SavedRecording:
    relative_path: str
    mime_type: str
    codec: str
    duration_ms: int
    size_bytes: int


@dataclass(frozen=True)
class RecordingClip:
    relative_path: str
    offset_ms: int


class RecordingStore:
    """Stores only final, per-segment audio under a session-scoped directory."""

    def __init__(self, root: Path, ffmpeg: str = "ffmpeg") -> None:
        self.root = root.resolve()
        self.ffmpeg = ffmpeg
        self.root.mkdir(parents=True, exist_ok=True)

    @staticmethod
    def duration_ms(pcm_16khz_mono: bytes) -> int:
        return round(len(pcm_16khz_mono) / (16_000 * 2) * 1000)

    def save(
        self,
        session_id: str,
        segment_id: str,
        pcm_16khz_mono: bytes,
    ) -> SavedRecording:
        session_dir = self._session_dir(session_id)
        session_dir.mkdir(parents=True, exist_ok=True)
        (session_dir / "complete.wav").unlink(missing_ok=True)
        for track_mix in session_dir.glob("track-*.wav"):
            track_mix.unlink(missing_ok=True)
        webm_path = session_dir / f"{segment_id}.webm"
        duration_ms = self.duration_ms(pcm_16khz_mono)
        try:
            subprocess.run(
                [
                    self.ffmpeg,
                    "-hide_banner",
                    "-loglevel",
                    "error",
                    "-f",
                    "s16le",
                    "-ar",
                    "16000",
                    "-ac",
                    "1",
                    "-i",
                    "pipe:0",
                    "-c:a",
                    "libopus",
                    "-b:a",
                    "24k",
                    "-application",
                    "voip",
                    "-y",
                    str(webm_path),
                ],
                input=pcm_16khz_mono,
                capture_output=True,
                check=True,
                timeout=30,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
            path = webm_path
            mime_type = "audio/webm"
            codec = "opus"
        except (FileNotFoundError, subprocess.SubprocessError):
            path = session_dir / f"{segment_id}.wav"
            with wave.open(str(path), "wb") as wav:
                wav.setnchannels(1)
                wav.setsampwidth(2)
                wav.setframerate(16_000)
                wav.writeframes(pcm_16khz_mono)
            mime_type = "audio/wav"
            codec = "pcm_s16le"
        return SavedRecording(
            relative_path=path.relative_to(self.root).as_posix(),
            mime_type=mime_type,
            codec=codec,
            duration_ms=duration_ms,
            size_bytes=path.stat().st_size,
        )

    def build_complete_wav(
        self,
        session_id: str,
        clips: list[RecordingClip],
        artifact_name: str = "complete.wav",
    ) -> Path:
        """Mix completed segment recordings onto one 16 kHz mono timeline."""
        if not clips:
            raise ValueError("Session has no saved recordings")

        session_dir = self._session_dir(session_id)
        session_dir.mkdir(parents=True, exist_ok=True)
        if not re.fullmatch(r"(?:complete|track-[0-9a-f-]+)\.wav", artifact_name):
            raise ValueError("Invalid recording artifact name")
        output_path = session_dir / artifact_name
        raw_path = session_dir / f"{artifact_name}.raw.tmp"
        wav_tmp_path = session_dir / f"{artifact_name}.tmp"
        decoded: list[tuple[int, bytes]] = []
        total_samples = 0

        for clip in clips:
            path = self.resolve(clip.relative_path)
            if path.parent != session_dir or not path.is_file():
                raise ValueError("Recording clip is outside the requested session")
            pcm = self._decode_pcm(path)
            pcm = pcm[: len(pcm) - (len(pcm) % 2)]
            offset_samples = max(0, round(clip.offset_ms * 16_000 / 1000))
            decoded.append((offset_samples, pcm))
            total_samples = max(total_samples, offset_samples + len(pcm) // 2)

        try:
            with raw_path.open("w+b") as raw:
                raw.truncate(total_samples * 2)
                for offset_samples, pcm in decoded:
                    raw.seek(offset_samples * 2)
                    existing = raw.read(len(pcm))
                    if len(existing) < len(pcm):
                        existing += b"\0" * (len(pcm) - len(existing))
                    raw.seek(offset_samples * 2)
                    raw.write(audioop.add(existing, pcm, 2))

            with wave.open(str(wav_tmp_path), "wb") as wav, raw_path.open("rb") as raw:
                wav.setnchannels(1)
                wav.setsampwidth(2)
                wav.setframerate(16_000)
                while chunk := raw.read(1024 * 1024):
                    wav.writeframesraw(chunk)
            wav_tmp_path.replace(output_path)
            return output_path
        finally:
            raw_path.unlink(missing_ok=True)
            wav_tmp_path.unlink(missing_ok=True)

    def _decode_pcm(self, path: Path) -> bytes:
        if path.suffix.lower() == ".wav":
            with wave.open(str(path), "rb") as wav:
                pcm = wav.readframes(wav.getnframes())
                channels = wav.getnchannels()
                sample_width = wav.getsampwidth()
                sample_rate = wav.getframerate()
            if sample_width != 2:
                pcm = audioop.lin2lin(pcm, sample_width, 2)
            if channels == 2:
                pcm = audioop.tomono(pcm, 2, 0.5, 0.5)
            elif channels != 1:
                raise ValueError("Unsupported WAV channel count")
            if sample_rate != 16_000:
                pcm, _ = audioop.ratecv(pcm, 2, 1, sample_rate, 16_000, None)
            return pcm

        try:
            result = subprocess.run(
                [
                    self.ffmpeg,
                    "-hide_banner",
                    "-loglevel",
                    "error",
                    "-i",
                    str(path),
                    "-f",
                    "s16le",
                    "-ar",
                    "16000",
                    "-ac",
                    "1",
                    "pipe:1",
                ],
                capture_output=True,
                check=True,
                timeout=60,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
        except (FileNotFoundError, subprocess.SubprocessError) as exc:
            raise ValueError(f"Could not decode recording: {path.name}") from exc
        return result.stdout

    def resolve(self, relative_path: str) -> Path:
        path = (self.root / relative_path).resolve()
        if self.root not in path.parents:
            raise ValueError("Recording path escapes storage root")
        return path

    def complete_path(self, session_id: str, artifact_name: str = "complete.wav") -> Path:
        if not re.fullmatch(r"(?:complete|track-[0-9a-f-]+)\.wav", artifact_name):
            raise ValueError("Invalid recording artifact name")
        return self._session_dir(session_id) / artifact_name

    def delete_session(self, session_id: str) -> None:
        session_dir = self._session_dir(session_id)
        if session_dir.exists():
            shutil.rmtree(session_dir)

    def backup_files(self, session_id: str, *, verify: bool) -> tuple[dict[str, int], bool]:
        """Read file sizes while recording. Check the final WAV frames once closed."""
        sizes = {}
        failed = False
        directory = self._session_dir(session_id) / "backup"
        for path in directory.glob("discord-*.wav"):
            match = re.fullmatch(r"discord-([0-9]+)\.wav", path.name)
            if not match or path.is_symlink():
                continue
            try:
                size = path.stat().st_size
                if verify:
                    with wave.open(str(path), "rb") as track:
                        frames = track.getnframes()
                        if not frames:
                            failed = True
                            continue
                        track.setpos(frames - 1)
                        if len(track.readframes(1)) != track.getsampwidth() * track.getnchannels():
                            failed = True
                            continue
                if size > 44:
                    sizes[match[1]] = size
            except (OSError, EOFError, wave.Error):
                failed = True
        return sizes, failed

    def open_backup_track(self, session_id: str, discord_user_id: str) -> wave.Wave_write:
        if not re.fullmatch(r"[0-9]+", discord_user_id):
            raise ValueError("Invalid Discord user id")
        directory = self._session_dir(session_id) / "backup"
        directory.mkdir(parents=True, exist_ok=True)
        track = wave.open(str(directory / f"discord-{discord_user_id}.wav"), "wb")
        track.setnchannels(2)
        track.setsampwidth(2)
        track.setframerate(48_000)
        return track

    def _session_dir(self, session_id: str) -> Path:
        if not session_id or any(character not in "0123456789abcdef-" for character in session_id):
            raise ValueError("Invalid session id")
        path = (self.root / session_id).resolve()
        if path.parent != self.root:
            raise ValueError("Invalid session recording directory")
        return path
