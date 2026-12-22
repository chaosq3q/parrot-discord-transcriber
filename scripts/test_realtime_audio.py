"""Replay a WAV through the production realtime adapter, without Discord."""
import argparse
import asyncio
import audioop
import time
import wave
from dataclasses import replace
from datetime import datetime, timezone

from parrot_caption.config import Settings
from parrot_caption.services.api_usage import ApiUsageTracker
from parrot_caption.services.audio import AudioSegment
from parrot_caption.services.realtime_transcription import RealtimeSpeakerStream
from parrot_caption.services.transcription import TranscriptionJob


async def replay(path):
    with wave.open(path, "rb") as wav:
        pcm = wav.readframes(wav.getnframes())
        if wav.getnchannels() == 2:
            pcm = audioop.tomono(pcm, wav.getsampwidth(), .5, .5)
        pcm = audioop.lin2lin(pcm, wav.getsampwidth(), 2)
        pcm, _ = audioop.ratecv(pcm, 2, 1, wav.getframerate(), 16000, None)
    start = time.perf_counter()
    previews, finals, errors = [], [], []

    async def result(value):
        (previews if value.job.audio.provisional else finals).append(value.text)
        if len(previews) == 1:
            print(f"First text {time.perf_counter() - start:.2f}s", flush=True)

    async def error(_job, exc):
        errors.append(str(exc))

    settings = Settings()
    stream = RealtimeSpeakerStream(settings, result, error, ApiUsageTracker(lambda: None))
    now = datetime.now(timezone.utc)
    job = TranscriptionJob(priority=1, sequence=1, audio=AudioSegment(
        "local-test", now, now, b"", provisional=True,
    ), username="test", display_name="Test", language_hint="yue")
    try:
        for offset in range(0, len(pcm), 3200):
            stream.put(replace(job, audio=replace(job.audio, pcm_16khz_mono=pcm[offset:offset+3200])))
            await asyncio.sleep(.1)
        committed = time.perf_counter()
        stream.put(replace(job, audio=replace(job.audio, pcm_16khz_mono=pcm, provisional=False)))
        await asyncio.wait_for(stream.finish(), 30)
        print(f"Audio {len(pcm)/32000:.2f}s; previews {len(previews)}; final latency {time.perf_counter()-committed:.2f}s")
        print("Errors", errors)
        print("Final", finals)
        assert not errors and len(finals) == 1
    finally:
        await stream.close()


if __name__ == "__main__":
    import sys
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser()
    parser.add_argument("wav")
    asyncio.run(replay(parser.parse_args().wav))
