import enum
import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class SessionStatus(str, enum.Enum):
    starting = "starting"
    active = "active"
    stopping = "stopping"
    stopped = "stopped"
    failed = "failed"


class SegmentStatus(str, enum.Enum):
    provisional = "provisional"
    final = "final"
    failed = "failed"


class JobStatus(str, enum.Enum):
    pending = "pending"
    running = "running"
    retry = "retry"
    completed = "completed"
    failed = "failed"
    cancelled = "cancelled"


class SessionRecord(Base):
    __tablename__ = "sessions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    guild_id: Mapped[str] = mapped_column(String(32), index=True)
    guild_name: Mapped[str] = mapped_column(String(200))
    voice_channel_id: Mapped[str] = mapped_column(String(32))
    voice_channel_name: Mapped[str] = mapped_column(String(200))
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    stopped_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    status: Mapped[SessionStatus] = mapped_column(default=SessionStatus.starting)
    notice_sent: Mapped[bool] = mapped_column(Boolean, default=False)
    transcript_count: Mapped[int] = mapped_column(Integer, default=0)
    translation_count: Mapped[int] = mapped_column(Integer, default=0)
    recording_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    recording_started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    recording_count: Mapped[int] = mapped_column(Integer, default=0)
    segments: Mapped[list["TranscriptSegment"]] = relationship(
        back_populates="session", cascade="all, delete-orphan"
    )


class Speaker(Base):
    __tablename__ = "speakers"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    discord_user_id: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    username: Mapped[str | None] = mapped_column(String(200))
    display_name: Mapped[str] = mapped_column(String(200))
    avatar_url: Mapped[str | None] = mapped_column(Text)
    first_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_seen_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    transcription_opt_out: Mapped[bool] = mapped_column(Boolean, default=False)


class TranscriptSegment(Base):
    __tablename__ = "transcript_segments"
    __table_args__ = (
        UniqueConstraint("session_id", "sequence_number", name="uq_session_sequence"),
        Index("ix_segment_audio_order", "session_id", "audio_started_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    session_id: Mapped[str] = mapped_column(ForeignKey("sessions.id", ondelete="CASCADE"))
    speaker_id: Mapped[str] = mapped_column(ForeignKey("speakers.id"))
    sequence_number: Mapped[int] = mapped_column(Integer)
    source_language: Mapped[str | None] = mapped_column(String(20))
    raw_text: Mapped[str] = mapped_column(Text, default="")
    corrected_text: Mapped[str | None] = mapped_column(Text)
    audio_started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    audio_ended_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, onupdate=utcnow
    )
    revision: Mapped[int] = mapped_column(Integer, default=1)
    status: Mapped[SegmentStatus] = mapped_column(default=SegmentStatus.provisional)
    model_name: Mapped[str] = mapped_column(String(100))
    processing_latency_ms: Mapped[float | None] = mapped_column(Float)
    confidence: Mapped[float | None] = mapped_column(Float)
    session: Mapped[SessionRecord] = relationship(back_populates="segments")
    speaker: Mapped[Speaker] = relationship()
    revisions: Mapped[list["TranscriptRevision"]] = relationship(
        cascade="all, delete-orphan", order_by="TranscriptRevision.revision"
    )
    translations: Mapped[list["Translation"]] = relationship(cascade="all, delete-orphan")
    recording: Mapped["AudioRecording | None"] = relationship(
        back_populates="segment", cascade="all, delete-orphan", uselist=False
    )


class TranscriptRevision(Base):
    __tablename__ = "transcript_revisions"
    __table_args__ = (
        UniqueConstraint("transcript_segment_id", "revision", name="uq_segment_revision"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    transcript_segment_id: Mapped[str] = mapped_column(
        ForeignKey("transcript_segments.id", ondelete="CASCADE"), index=True
    )
    revision: Mapped[int] = mapped_column(Integer)
    raw_text: Mapped[str] = mapped_column(Text)
    corrected_text: Mapped[str | None] = mapped_column(Text)
    reason: Mapped[str] = mapped_column(String(100), default="transcription")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Translation(Base):
    __tablename__ = "translations"
    __table_args__ = (
        UniqueConstraint(
            "transcript_segment_id",
            "transcript_revision",
            "target_language",
            "model_name",
            "model_version",
            "prompt_version",
            name="uq_translation_cache_key",
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    transcript_segment_id: Mapped[str] = mapped_column(
        ForeignKey("transcript_segments.id", ondelete="CASCADE"), index=True
    )
    transcript_revision: Mapped[int] = mapped_column(Integer)
    target_language: Mapped[str] = mapped_column(String(20))
    translated_text: Mapped[str] = mapped_column(Text, default="")
    detected_source_language: Mapped[str | None] = mapped_column(String(20))
    uncertain_terms: Mapped[list] = mapped_column(JSON, default=list)
    model_name: Mapped[str] = mapped_column(String(100))
    model_version: Mapped[str] = mapped_column(String(100), default="local")
    prompt_version: Mapped[str] = mapped_column(String(30))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    status: Mapped[JobStatus] = mapped_column(default=JobStatus.pending)
    processing_latency_ms: Mapped[float | None] = mapped_column(Float)
    error: Mapped[str | None] = mapped_column(Text)


class ViewerPreference(Base):
    __tablename__ = "viewer_preferences"

    viewer_id: Mapped[str] = mapped_column(String(64), primary_key=True)
    target_language: Mapped[str] = mapped_column(String(20), default="en")
    show_original: Mapped[bool] = mapped_column(Boolean, default=True)
    show_translation: Mapped[bool] = mapped_column(Boolean, default=True)
    show_provisional: Mapped[bool] = mapped_column(Boolean, default=True)
    auto_scroll: Mapped[bool] = mapped_column(Boolean, default=True)
    speaker_filter: Mapped[list] = mapped_column(JSON, default=list)
    font_size: Mapped[int] = mapped_column(Integer, default=16)
    show_timestamps: Mapped[bool] = mapped_column(Boolean, default=True)
    show_language_labels: Mapped[bool] = mapped_column(Boolean, default=True)
    show_mandarin_pinyin: Mapped[bool] = mapped_column(Boolean, default=False)


class GlossaryTerm(Base):
    __tablename__ = "glossary_terms"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    guild_id: Mapped[str] = mapped_column(String(32), index=True)
    source_term: Mapped[str] = mapped_column(String(250))
    preferred_translation: Mapped[str] = mapped_column(String(250))
    language: Mapped[str] = mapped_column(String(20))
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)


class TranslationJob(Base):
    __tablename__ = "translation_jobs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    translation_id: Mapped[str] = mapped_column(
        ForeignKey("translations.id", ondelete="CASCADE"), unique=True
    )
    status: Mapped[JobStatus] = mapped_column(default=JobStatus.pending, index=True)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    next_attempt_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_error: Mapped[str | None] = mapped_column(Text)


class AudioRecording(Base):
    __tablename__ = "audio_recordings"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    session_id: Mapped[str] = mapped_column(
        ForeignKey("sessions.id", ondelete="CASCADE"), index=True
    )
    transcript_segment_id: Mapped[str] = mapped_column(
        ForeignKey("transcript_segments.id", ondelete="CASCADE"), unique=True, index=True
    )
    relative_path: Mapped[str] = mapped_column(Text)
    mime_type: Mapped[str] = mapped_column(String(100))
    codec: Mapped[str] = mapped_column(String(30))
    duration_ms: Mapped[int] = mapped_column(Integer)
    size_bytes: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    segment: Mapped[TranscriptSegment] = relationship(back_populates="recording")


class SystemEvent(Base):
    __tablename__ = "system_events"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    event_type: Mapped[str] = mapped_column(String(100), index=True)
    severity: Mapped[str] = mapped_column(String(20), default="info")
    message: Mapped[str] = mapped_column(Text)
    event_metadata: Mapped[dict] = mapped_column("metadata", JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)


class ApiUsageEvent(Base):
    """Metadata-only ledger for every outbound translation-provider request."""

    __tablename__ = "api_usage_events"
    __table_args__ = (
        Index("ix_api_usage_provider_created", "provider", "created_at"),
        Index("ix_api_usage_session_created", "session_id", "created_at"),
        Index("ix_api_usage_status_created", "status", "created_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    provider: Mapped[str] = mapped_column(String(40))
    operation: Mapped[str] = mapped_column(String(40), default="translation")
    model_name: Mapped[str | None] = mapped_column(String(150))
    session_id: Mapped[str | None] = mapped_column(String(36))
    segment_id: Mapped[str | None] = mapped_column(String(36))
    translation_id: Mapped[str | None] = mapped_column(String(36))
    source_language: Mapped[str | None] = mapped_column(String(20))
    target_language: Mapped[str | None] = mapped_column(String(20))
    status: Mapped[str] = mapped_column(String(20))
    http_status: Mapped[int | None] = mapped_column(Integer)
    source_characters: Mapped[int] = mapped_column(Integer, default=0)
    request_characters: Mapped[int] = mapped_column(Integer, default=0)
    response_characters: Mapped[int] = mapped_column(Integer, default=0)
    request_bytes: Mapped[int] = mapped_column(Integer, default=0)
    response_bytes: Mapped[int] = mapped_column(Integer, default=0)
    prompt_tokens: Mapped[int | None] = mapped_column(Integer)
    completion_tokens: Mapped[int | None] = mapped_column(Integer)
    total_tokens: Mapped[int | None] = mapped_column(Integer)
    latency_ms: Mapped[float] = mapped_column(Float, default=0)
    error_type: Mapped[str | None] = mapped_column(String(120))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
