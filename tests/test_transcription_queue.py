import asyncio
from datetime import datetime, timedelta, timezone

from parrot_caption.config import Settings
from parrot_caption.services.audio import AudioSegment
from parrot_caption.services.transcription import (
    TranscriptionJob,
    TranscriptionQueue,
    TranscriptionResult,
)


def make_job(started, ended, text_number):
    return TranscriptionJob(
        priority=1,
        sequence=1,
        audio=AudioSegment(
            "speaker",
            started,
            ended,
            b"\0\0" * 1600,
            provisional=True,
        ),
        username="speaker",
        display_name="Speaker",
        previous_text=str(text_number),
    )


async def test_only_latest_provisional_window_is_transcribed():
    results = []

    async def on_result(result):
        results.append(result.text)

    queue = TranscriptionQueue(Settings(), on_result)

    def transcribe(job):
        return TranscriptionResult(
            job=job,
            text=job.previous_text,
            language="en",
            confidence=1,
            latency_ms=1,
        )

    queue.transcriber.transcribe = transcribe
    started = datetime.now(timezone.utc)
    first = make_job(started, started + timedelta(seconds=2), 1)
    second = make_job(started, started + timedelta(seconds=4), 2)
    await queue.put(first)
    await queue.put(second)
    worker = asyncio.create_task(queue.run())
    await queue.queue.join()
    worker.cancel()
    await asyncio.gather(worker, return_exceptions=True)

    assert results == ["2"]


async def test_final_inference_retries_once_without_killing_worker():
    results = []
    calls = 0

    async def on_result(result):
        results.append(result.text)

    queue = TranscriptionQueue(Settings(), on_result)

    def transcribe(job):
        nonlocal calls
        calls += 1
        if calls == 1:
            raise RuntimeError("temporary failure")
        return TranscriptionResult(job, "recovered", "en", 1, 1)

    queue.transcriber.transcribe = transcribe
    started = datetime.now(timezone.utc)
    job = make_job(started, started + timedelta(seconds=5), 1)
    job.audio.provisional = False
    job.priority = 0
    await queue.put(job)
    worker = asyncio.create_task(queue.run())
    await queue.queue.join()
    worker.cancel()
    await asyncio.gather(worker, return_exceptions=True)

    assert calls == 2
    assert results == ["recovered"]
