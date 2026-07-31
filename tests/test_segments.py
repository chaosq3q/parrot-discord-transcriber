from datetime import datetime, timedelta, timezone

from parrot_caption.models import (
    JobStatus,
    SegmentStatus,
    SessionRecord,
    SessionStatus,
    Translation,
    TranslationJob,
)
from parrot_caption.schemas import SegmentCreate, SegmentUpdate
from parrot_caption.services.segments import create_segment, ordered_segments, revise_segment


def session_record(db):
    record = SessionRecord(
        guild_id="g1",
        guild_name="Guild",
        voice_channel_id="c1",
        voice_channel_name="Voice",
        status=SessionStatus.active,
    )
    db.add(record)
    db.commit()
    return record


def segment_data(session_id, sequence, started, text="hello"):
    return SegmentCreate(
        session_id=session_id,
        discord_user_id=f"user-{sequence}",
        username=f"discord_user_{sequence}",
        display_name=f"Speaker {sequence}",
        sequence_number=sequence,
        raw_text=text,
        audio_started_at=started,
        audio_ended_at=started + timedelta(seconds=1),
        status=SegmentStatus.final,
    )


def test_segments_order_by_audio_start_not_completion(db):
    record = session_record(db)
    now = datetime.now(timezone.utc)
    create_segment(db, segment_data(record.id, 1, now + timedelta(seconds=10)))
    create_segment(db, segment_data(record.id, 2, now))
    result = ordered_segments(db, record.id)
    assert [item.sequence_number for item in result] == [2, 1]
    assert result[0].speaker.username == "discord_user_2"


def test_revision_preserves_history_and_invalidates_pending_translation(db):
    record = session_record(db)
    now = datetime.now(timezone.utc)
    segment = create_segment(db, segment_data(record.id, 1, now, "raw one"))
    translation = Translation(
        transcript_segment_id=segment.id,
        transcript_revision=1,
        target_language="en",
        translated_text="",
        model_name="qwen",
        model_version="local",
        prompt_version="v1",
        status=JobStatus.pending,
    )
    db.add(translation)
    db.flush()
    job = TranslationJob(translation_id=translation.id)
    db.add(job)
    db.commit()
    revised = revise_segment(
        db,
        segment,
        SegmentUpdate(
            raw_text="raw two",
            audio_ended_at=now + timedelta(seconds=2),
            status=SegmentStatus.final,
        ),
    )
    db.refresh(translation)
    assert revised.revision == 2
    assert [item.raw_text for item in revised.revisions] == ["raw one", "raw two"]
    assert translation.status == JobStatus.failed
    assert translation.error == "invalidated_by_revision"
    db.refresh(job)
    assert job.status == JobStatus.failed
    assert job.last_error == "invalidated_by_revision"


def test_metadata_only_finalization_does_not_create_duplicate_revision(db):
    record = session_record(db)
    now = datetime.now(timezone.utc)
    segment = create_segment(db, segment_data(record.id, 1, now, "same words"))
    translation = Translation(
        transcript_segment_id=segment.id,
        transcript_revision=1,
        target_language="en",
        translated_text="same words",
        model_name="qwen",
        model_version="local",
        prompt_version="v1",
        status=JobStatus.completed,
    )
    db.add(translation)
    db.commit()

    revised = revise_segment(
        db,
        segment,
        SegmentUpdate(
            raw_text="same words",
            audio_ended_at=now + timedelta(seconds=3),
            status=SegmentStatus.final,
        ),
    )

    assert revised.revision == 1
    assert revised.audio_ended_at.replace(tzinfo=timezone.utc) == now + timedelta(seconds=3)
    db.refresh(translation)
    assert translation.status == JobStatus.completed
