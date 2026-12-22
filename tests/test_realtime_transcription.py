import asyncio
import base64
import json
from dataclasses import replace
from datetime import datetime, timedelta, timezone

import pytest

from parrot_caption.config import Settings
from parrot_caption.services.api_usage import ApiUsageTracker
from parrot_caption.services.audio import AudioSegment, PerUserSegmenter
from parrot_caption.services.realtime_transcription import RealtimeSpeakerStream
from parrot_caption.services.transcription import TranscriptionJob


class FakeSocket:
    def __init__(self):
        self.events = asyncio.Queue()
        self.sent = []
        self.turn = 1
        self.fail_setup = False

    async def __aenter__(self):
        return self

    async def __aexit__(self, *_args):
        return None

    def __aiter__(self):
        return self

    async def __anext__(self):
        return await self.events.get()

    async def send(self, raw):
        event = json.loads(raw)
        self.sent.append(event)
        if event["type"] == "session.update":
            await self.emit({"type": "error" if self.fail_setup else "session.updated"})
        elif event["type"] == "input_audio_buffer.append":
            await self.emit({
                "type": "conversation.item.input_audio_transcription.delta",
                "item_id": f"item-{self.turn}", "delta": "hello ",
            })
        elif event["type"] == "input_audio_buffer.commit":
            await self.emit({"type": "input_audio_buffer.committed", "item_id": f"item-{self.turn}"})
            await self.emit({
                "type": "conversation.item.input_audio_transcription.completed",
                "item_id": f"item-{self.turn}", "transcript": "hello world",
            })
            self.turn += 1

    async def emit(self, event):
        await self.events.put(json.dumps(event))


def make_job(user="speaker", started=None):
    now = started or datetime.now(timezone.utc)
    return TranscriptionJob(
        priority=1, sequence=1,
        audio=AudioSegment(user, now, now + timedelta(seconds=1), b"\0\0" * 16000, provisional=True),
        username=user, display_name=user, session_id="live-session",
    )


async def test_live_deltas_arrive_before_commit_and_final_audio_is_not_uploaded_twice(monkeypatch):
    socket = FakeSocket()
    calls = []

    def connect(url, **kwargs):
        assert url == "wss://api.openai.com/v1/realtime?intent=transcription"
        assert kwargs["additional_headers"]["Authorization"] == "Bearer offline-test-credential"
        return socket

    monkeypatch.setattr("parrot_caption.services.realtime_transcription.connect", connect)
    results = []
    preview = asyncio.Event()

    async def on_result(result):
        results.append(result)
        if result.job.audio.provisional:
            preview.set()

    async def on_error(job, error):
        calls.append(error)

    tracker = ApiUsageTracker(lambda: None)
    stream = RealtimeSpeakerStream(Settings(
        openai_api_key="offline-test-credential", openai_transcription_model="gpt-live-transcribe",
    ), on_result, on_error, tracker)
    job = make_job()
    job = replace(job, language_hint="yue", previous_text="我哋講緊即時字幕同翻譯。")
    stream.put(job)
    await asyncio.wait_for(preview.wait(), 2)
    assert results[0].text == "hello "
    assert not any(event["type"].endswith(".commit") for event in socket.sent)
    config = socket.sent[0]["session"]["audio"]["input"]
    assert config["format"] == {"type": "audio/pcm", "rate": 24000}
    assert config["transcription"]["languages"] == ["yue", "cmn", "en"]
    assert config["transcription"]["delay"] == "low"
    assert config["turn_detection"] is None
    turn_config = next(event for event in socket.sent[1:] if event["type"] == "session.update")
    prompt = turn_config["session"]["audio"]["input"]["transcription"]["prompt"]
    assert "主要使用香港粵語" in prompt
    assert job.previous_text in prompt

    final_pcm = job.audio.pcm_16khz_mono + b"\0\0" * 1600
    stream.put(replace(job, audio=replace(job.audio, provisional=False, pcm_16khz_mono=final_pcm)))
    await asyncio.wait_for(stream.finish(), 2)
    assert not calls
    assert results[-1].text == "hello world"
    assert results[-1].job.audio.provisional is False
    assert results[-1].job.audio.pcm_16khz_mono == final_pcm
    packets = [base64.b64decode(event["audio"]) for event in socket.sent if event["type"].endswith(".append")]
    assert abs(sum(map(len, packets)) - len(final_pcm) * 3 // 2) <= 2
    assert sum(event["type"].endswith(".commit") for event in socket.sent) == 1
    assert not stream.turns  # Completed turns release their raw audio.
    usage = tracker.queue.get_nowait()
    assert usage.model_name == "gpt-live-transcribe"
    assert usage.session_id == "live-session"
    assert usage.operation == "realtime_transcription"


async def test_overlapping_speakers_have_independent_connections(monkeypatch):
    sockets = []

    def connect(*_args, **_kwargs):
        socket = FakeSocket()
        sockets.append(socket)
        return socket

    monkeypatch.setattr("parrot_caption.services.realtime_transcription.connect", connect)
    speakers = []

    async def on_result(result):
        if not result.job.audio.provisional:
            speakers.append(result.job.audio.discord_user_id)

    async def on_error(*_args):
        pytest.fail("unexpected transcription error")

    streams = []
    for user in ("alex", "sam"):
        stream = RealtimeSpeakerStream(Settings(openai_api_key="offline-test-credential"), on_result, on_error, ApiUsageTracker(lambda: None))
        job = make_job(user)
        stream.put(job)
        stream.put(replace(job, audio=replace(job.audio, provisional=False)))
        streams.append(stream)
    await asyncio.wait_for(asyncio.gather(*(stream.finish() for stream in streams)), 2)
    assert len(sockets) == 2
    assert sorted(speakers) == ["alex", "sam"]


async def test_session_error_is_visible_and_does_not_silently_fall_back_to_file_upload(monkeypatch):
    socket = FakeSocket()
    socket.fail_setup = True
    monkeypatch.setattr("parrot_caption.services.realtime_transcription.connect", lambda *_args, **_kwargs: socket)
    errors = []

    async def on_result(_result):
        pytest.fail("failed session must not produce a completed transcript")

    async def on_error(_job, error):
        errors.append(str(error))

    stream = RealtimeSpeakerStream(Settings(openai_api_key="offline-test-credential"), on_result, on_error, ApiUsageTracker(lambda: None))
    stream.put(make_job())
    await asyncio.wait_for(stream.finish(), 2)
    assert "rejected" in stream.error
    assert "offline-test-credential" not in errors[0]
    assert not stream.connected
    assert len(socket.sent) == 1


def test_segmenter_streams_only_new_pcm_and_keeps_full_audio_for_recording():
    import array

    frames, final = [], []
    segmenter = PerUserSegmenter(final.append, on_frame=frames.append, min_segment_ms=100)
    packet = array.array("h", [1000] * 9600).tobytes()
    for _ in range(3):
        segmenter.feed("speaker", packet)
    segmenter.flush()
    assert len(frames) >= 2
    assert b"".join(frame.pcm_16khz_mono for frame in frames) == final[-1].pcm_16khz_mono
    assert all(frame.started_at == final[-1].started_at for frame in frames)


def test_realtime_keeps_one_turn_across_short_pauses_and_thirty_seconds(monkeypatch):
    import array
    from parrot_caption.main import Runtime

    class Clock:
        current = datetime.now(timezone.utc)

        @classmethod
        def now(cls, _timezone):
            return cls.current

    monkeypatch.setattr("parrot_caption.services.audio.datetime", Clock)
    runtime = Runtime(Settings(
        transcription_provider="openai", openai_transcription_model="gpt-live-transcribe",
        end_silence_ms=10_000, realtime_max_segment_ms=120_000,
    ))
    frames, completed = [], []
    runtime.segmenter.on_frame = frames.append
    runtime.segmenter.on_segment = lambda audio: completed.append(audio) if not audio.provisional else None
    packet = array.array("h", [1000] * 9600).tobytes()
    started = Clock.current
    for second in range(36):
        Clock.current = started + timedelta(seconds=second)
        runtime.segmenter.feed("speaker", packet)
        runtime.segmenter.tick(Clock.current + timedelta(milliseconds=700))
    assert not completed
    assert frames and all(frame.started_at == started for frame in frames)
    runtime.segmenter.tick(Clock.current + timedelta(seconds=9))
    assert not completed
    runtime.segmenter.tick(Clock.current + timedelta(seconds=10))
    assert len(completed) == 1
    assert completed[0].started_at == started
