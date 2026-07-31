from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import sessionmaker

import parrot_caption.main as main_module
from parrot_caption.config import Settings
from parrot_caption.main import Runtime
from parrot_caption.models import (
    SegmentStatus,
    SessionRecord,
    SessionStatus,
    TranscriptSegment,
)
from parrot_caption.services.audio import AudioSegment
from parrot_caption.services.transcription import TranscriptionJob, TranscriptionResult


def result(started, ended, text, provisional, sequence):
    audio = AudioSegment(
        "same-speaker",
        started,
        ended,
        b"\0\0" * 1600,
        provisional=provisional,
    )
    job = TranscriptionJob(
        priority=1 if provisional else 0,
        sequence=sequence,
        audio=audio,
        username="same-speaker",
        display_name="Same Speaker",
    )
    return TranscriptionResult(job, text, "en", 0.9, 10)


async def test_distinct_audio_buffers_never_merge_for_same_speaker(db, monkeypatch):
    factory = sessionmaker(bind=db.bind, expire_on_commit=False)
    monkeypatch.setattr(main_module, "SessionLocal", factory)
    record = SessionRecord(
        guild_id="g",
        guild_name="Guild",
        voice_channel_id="c",
        voice_channel_name="Channel",
        status=SessionStatus.active,
        recording_enabled=False,
    )
    db.add(record)
    db.commit()

    runtime = Runtime(Settings(enable_whisper=False, enable_discord=False))
    runtime.activate_session(record.id)
    first_start = datetime.now(timezone.utc)
    second_start = first_start + timedelta(seconds=31)
    first_audio = AudioSegment(
        "same-speaker",
        first_start,
        first_start + timedelta(seconds=5),
        b"\0\0" * 1600,
        provisional=True,
    )
    second_audio = AudioSegment(
        "same-speaker",
        second_start,
        second_start + timedelta(seconds=5),
        b"\0\0" * 1600,
        provisional=True,
    )
    first_sequence = runtime._sequence_for_audio(first_audio)
    second_sequence = runtime._sequence_for_audio(second_audio)
    assert first_sequence != second_sequence
    assert runtime._sequence_for_audio(first_audio) == first_sequence

    await runtime._on_transcription(
        result(
            first_start,
            first_start + timedelta(seconds=5),
            "first message",
            True,
            first_sequence,
        )
    )
    await runtime._on_transcription(
        result(
            second_start,
            second_start + timedelta(seconds=5),
            "second message",
            True,
            second_sequence,
        )
    )
    await runtime._on_transcription(
        result(
            second_start,
            second_start + timedelta(seconds=10),
            "",
            False,
            second_sequence,
        )
    )
    await runtime._on_transcription(
        result(
            first_start,
            first_start + timedelta(seconds=10),
            "first message",
            False,
            first_sequence,
        )
    )

    with factory() as check:
        segments = list(
            check.scalars(
                select(TranscriptSegment).order_by(TranscriptSegment.audio_started_at)
            )
        )

    assert len(segments) == 2
    assert [segment.raw_text for segment in segments] == [
        "first message",
        "second message",
    ]
    assert [segment.status for segment in segments] == [
        SegmentStatus.final,
        SegmentStatus.final,
    ]
    assert segments[0].sequence_number != segments[1].sequence_number


async def test_final_result_wins_when_checkpoint_timestamp_is_later(db, monkeypatch):
    factory = sessionmaker(bind=db.bind, expire_on_commit=False)
    monkeypatch.setattr(main_module, "SessionLocal", factory)
    record = SessionRecord(
        guild_id="g",
        guild_name="Guild",
        voice_channel_id="c",
        voice_channel_name="Channel",
        status=SessionStatus.active,
        recording_enabled=False,
    )
    db.add(record)
    db.commit()

    runtime = Runtime(Settings(enable_whisper=False, enable_discord=False))
    runtime.activate_session(record.id)
    started = datetime.now(timezone.utc)

    await runtime._on_transcription(
        result(
            started,
            started + timedelta(seconds=8),
            "checkpoint text",
            True,
            1,
        )
    )
    await runtime._on_transcription(
        result(
            started,
            started + timedelta(seconds=5),
            "checkpoint text",
            False,
            1,
        )
    )

    with factory() as check:
        segment = check.scalar(select(TranscriptSegment))

    assert segment.status == SegmentStatus.final
    assert segment.audio_ended_at == (started + timedelta(seconds=5)).replace(tzinfo=None)


async def test_activate_session_closes_orphaned_provisional_rows(db, monkeypatch):
    factory = sessionmaker(bind=db.bind, expire_on_commit=False)
    monkeypatch.setattr(main_module, "SessionLocal", factory)
    record = SessionRecord(
        guild_id="g",
        guild_name="Guild",
        voice_channel_id="c",
        voice_channel_name="Channel",
        status=SessionStatus.active,
        recording_enabled=False,
    )
    db.add(record)
    db.commit()

    runtime = Runtime(Settings(enable_whisper=False, enable_discord=False))
    runtime.activate_session(record.id)
    started = datetime.now(timezone.utc)
    await runtime._on_transcription(
        result(
            started,
            started + timedelta(seconds=3),
            "unfinished",
            True,
            1,
        )
    )

    runtime.activate_session(record.id)

    with factory() as check:
        segment = check.scalar(select(TranscriptSegment))

    assert segment.status == SegmentStatus.final
