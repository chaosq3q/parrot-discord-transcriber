from sqlalchemy import func, select, update
from sqlalchemy.orm import Session, joinedload

from ..models import (
    JobStatus,
    SessionRecord,
    Speaker,
    TranscriptRevision,
    TranscriptSegment,
    Translation,
    TranslationJob,
)
from ..schemas import SegmentCreate, SegmentUpdate


def get_or_create_speaker(db: Session, data: SegmentCreate) -> Speaker:
    speaker = db.scalar(select(Speaker).where(Speaker.discord_user_id == data.discord_user_id))
    if speaker:
        speaker.username = data.username
        speaker.display_name = data.display_name
        speaker.avatar_url = data.avatar_url
        return speaker
    speaker = Speaker(
        discord_user_id=data.discord_user_id,
        username=data.username,
        display_name=data.display_name,
        avatar_url=data.avatar_url,
    )
    db.add(speaker)
    db.flush()
    return speaker


def create_segment(db: Session, data: SegmentCreate) -> TranscriptSegment:
    speaker = get_or_create_speaker(db, data)
    if speaker.transcription_opt_out:
        raise PermissionError("Speaker opted out")
    segment = TranscriptSegment(
        session_id=data.session_id,
        speaker_id=speaker.id,
        sequence_number=data.sequence_number,
        source_language=data.source_language,
        raw_text=data.raw_text,
        audio_started_at=data.audio_started_at,
        audio_ended_at=data.audio_ended_at,
        status=data.status,
        model_name=data.model_name,
        processing_latency_ms=data.processing_latency_ms,
        confidence=data.confidence,
    )
    db.add(segment)
    db.flush()
    db.add(
        TranscriptRevision(
            transcript_segment_id=segment.id,
            revision=1,
            raw_text=data.raw_text,
            corrected_text=None,
        )
    )
    db.execute(
        update(SessionRecord)
        .where(SessionRecord.id == data.session_id)
        .values(transcript_count=SessionRecord.transcript_count + 1)
    )
    db.commit()
    return load_segment(db, segment.id)


def revise_segment(db: Session, segment: TranscriptSegment, data: SegmentUpdate) -> TranscriptSegment:
    content_changed = (
        segment.raw_text != data.raw_text
        or segment.corrected_text != data.corrected_text
    )
    if not content_changed:
        segment.source_language = data.source_language
        segment.audio_ended_at = data.audio_ended_at
        segment.status = data.status
        segment.processing_latency_ms = data.processing_latency_ms
        segment.confidence = data.confidence
        db.commit()
        return load_segment(db, segment.id)

    segment.revision += 1
    segment.raw_text = data.raw_text
    segment.corrected_text = data.corrected_text
    segment.source_language = data.source_language
    segment.audio_ended_at = data.audio_ended_at
    segment.status = data.status
    segment.processing_latency_ms = data.processing_latency_ms
    segment.confidence = data.confidence
    db.add(
        TranscriptRevision(
            transcript_segment_id=segment.id,
            revision=segment.revision,
            raw_text=data.raw_text,
            corrected_text=data.corrected_text,
            reason=data.reason,
        )
    )
    invalidated_translation_ids = list(
        db.scalars(
            select(Translation.id).where(
                Translation.transcript_segment_id == segment.id,
                Translation.transcript_revision < segment.revision,
                Translation.status.in_(
                    [JobStatus.pending, JobStatus.running, JobStatus.retry]
                ),
            )
        )
    )
    db.execute(
        update(Translation)
        .where(
            Translation.transcript_segment_id == segment.id,
            Translation.transcript_revision < segment.revision,
            Translation.status.in_([JobStatus.pending, JobStatus.running, JobStatus.retry]),
        )
        .values(status=JobStatus.failed, error="invalidated_by_revision")
    )
    if invalidated_translation_ids:
        db.execute(
            update(TranslationJob)
            .where(TranslationJob.translation_id.in_(invalidated_translation_ids))
            .values(status=JobStatus.failed, last_error="invalidated_by_revision")
        )
    db.commit()
    return load_segment(db, segment.id)


def load_segment(db: Session, segment_id: str) -> TranscriptSegment:
    segment = db.scalar(
        select(TranscriptSegment)
        .options(
            joinedload(TranscriptSegment.speaker),
            joinedload(TranscriptSegment.translations),
            joinedload(TranscriptSegment.recording),
        )
        .where(TranscriptSegment.id == segment_id)
    )
    if segment is None:
        raise LookupError("Segment not found")
    return segment


def ordered_segments(db: Session, session_id: str) -> list[TranscriptSegment]:
    return list(
        db.scalars(
            select(TranscriptSegment)
            .options(
                joinedload(TranscriptSegment.speaker),
                joinedload(TranscriptSegment.translations),
                joinedload(TranscriptSegment.recording),
            )
            .where(TranscriptSegment.session_id == session_id)
            .order_by(TranscriptSegment.audio_started_at, TranscriptSegment.sequence_number)
        ).unique()
    )


def paged_segments(
    db: Session,
    session_id: str,
    *,
    limit: int,
    before_sequence: int | None = None,
    speaker_id: str | None = None,
    recordings_only: bool = False,
) -> list[TranscriptSegment]:
    statement = (
        select(TranscriptSegment)
        .options(
            joinedload(TranscriptSegment.speaker),
            joinedload(TranscriptSegment.translations),
            joinedload(TranscriptSegment.recording),
        )
        .where(TranscriptSegment.session_id == session_id)
    )
    if before_sequence is not None:
        statement = statement.where(
            TranscriptSegment.sequence_number < before_sequence
        )
    if speaker_id is not None:
        statement = statement.where(TranscriptSegment.speaker_id == speaker_id)
    if recordings_only:
        statement = statement.join(TranscriptSegment.recording)
    newest_first = list(
        db.scalars(
            statement.order_by(
                TranscriptSegment.sequence_number.desc(),
                TranscriptSegment.audio_started_at.desc(),
            ).limit(limit)
        ).unique()
    )
    return list(reversed(newest_first))


def next_sequence(db: Session, session_id: str) -> int:
    return int(
        db.scalar(
            select(func.coalesce(func.max(TranscriptSegment.sequence_number), 0)).where(
                TranscriptSegment.session_id == session_id
            )
        )
        + 1
    )
