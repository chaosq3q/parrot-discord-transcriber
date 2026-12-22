from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, SecretStr

from .models import JobStatus, SegmentStatus, SessionStatus


class LoginRequest(BaseModel):
    code: str = Field(min_length=1, max_length=256)
    role: Literal["viewer", "admin"] = "viewer"


class SessionCreate(BaseModel):
    guild_id: str
    guild_name: str = ""
    voice_channel_id: str
    voice_channel_name: str = ""
    recording_enabled: bool = False


class SessionStopRequest(BaseModel):
    save_to_history: bool = True


class RecordingPolicyUpdate(BaseModel):
    enabled: bool


class SessionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    guild_id: str
    guild_name: str
    voice_channel_id: str
    voice_channel_name: str
    started_at: datetime
    stopped_at: datetime | None
    status: SessionStatus
    notice_sent: bool
    transcript_count: int
    translation_count: int
    recording_enabled: bool
    recording_started_at: datetime | None
    recording_count: int


class SpeakerRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    discord_user_id: str
    username: str | None
    display_name: str
    avatar_url: str | None
    transcription_opt_out: bool


class TranslationRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    transcript_segment_id: str
    transcript_revision: int
    target_language: str
    translated_text: str
    detected_source_language: str | None
    uncertain_terms: list
    prompt_version: str
    created_at: datetime
    status: JobStatus
    processing_latency_ms: float | None
    error: str | None


class AudioRecordingRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    mime_type: str
    codec: str
    duration_ms: int
    size_bytes: int
    created_at: datetime


class RecordingTrackRead(BaseModel):
    speaker: SpeakerRead
    clip_count: int
    duration_ms: int
    size_bytes: int
    first_started_at: datetime
    last_ended_at: datetime


class SegmentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    session_id: str
    speaker_id: str
    sequence_number: int
    source_language: str | None
    raw_text: str
    corrected_text: str | None
    audio_started_at: datetime
    audio_ended_at: datetime
    created_at: datetime
    updated_at: datetime
    revision: int
    status: SegmentStatus
    model_name: str
    processing_latency_ms: float | None
    confidence: float | None
    speaker: SpeakerRead
    translations: list[TranslationRead] = []
    recording: AudioRecordingRead | None = None


class SegmentCreate(BaseModel):
    session_id: str
    discord_user_id: str
    username: str | None = None
    display_name: str
    avatar_url: str | None = None
    sequence_number: int
    source_language: str | None = None
    raw_text: str
    audio_started_at: datetime
    audio_ended_at: datetime
    status: SegmentStatus = SegmentStatus.final
    model_name: str = "mock"
    processing_latency_ms: float | None = None
    confidence: float | None = None


class SegmentUpdate(BaseModel):
    raw_text: str
    corrected_text: str | None = None
    source_language: str | None = None
    audio_ended_at: datetime
    status: SegmentStatus
    reason: str = "transcription"
    processing_latency_ms: float | None = None
    confidence: float | None = None


class TranslationRequest(BaseModel):
    segment_id: str
    target_language: str = Field(min_length=2, max_length=20)


class TranslationFocusRequest(BaseModel):
    segment_ids: list[str] = Field(default_factory=list, max_length=100)
    target_language: str = Field(min_length=2, max_length=20)


class PreferenceUpdate(BaseModel):
    target_language: str = "en"
    show_original: bool = True
    show_translation: bool = True
    show_provisional: bool = True
    auto_scroll: bool = True
    speaker_filter: list[str] = []
    font_size: int = Field(default=16, ge=12, le=28)
    show_timestamps: bool = True
    show_language_labels: bool = True
    show_mandarin_pinyin: bool = False


class PrivacyUpdate(BaseModel):
    transcription_opt_out: bool


class ManualSegmentCorrection(BaseModel):
    corrected_text: str | None = Field(default=None, max_length=20_000)


class GlossaryCreate(BaseModel):
    segment_id: str
    source_term: str = Field(min_length=1, max_length=250)
    preferred_translation: str = Field(min_length=1, max_length=250)
    language: str = Field(min_length=2, max_length=20)


class GlossaryRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    guild_id: str
    source_term: str
    preferred_translation: str
    language: str
    enabled: bool


class DiscordTokenUpdate(BaseModel):
    token: str = Field(min_length=20, max_length=256)


class ModelConfigUpdate(BaseModel):
    transcription_provider: Literal["whisper", "openai", "personal-qwen"] = "whisper"
    openai_transcription_model: Literal["gpt-live-transcribe", "gpt-transcribe"] = "gpt-transcribe"
    openai_realtime_delay: Literal["minimal", "low", "medium", "high", "xhigh"] = "low"
    whisper_model: Literal["large-v3", "turbo", "cantonese-turbo-local"]
    whisper_enabled: bool = False
    translation_provider: Literal["azure", "google", "lm_studio", "openai"]
    azure_translator_key: str | None = Field(default=None, max_length=512)
    azure_translator_region: str = Field(default="eastasia", min_length=2, max_length=100)
    google_translate_api_key: str | None = Field(default=None, max_length=512)
    openai_translation_model: str | None = Field(
        default=None, pattern=r"^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$"
    )
    lm_studio_url: str = Field(min_length=8, max_length=500)
    lm_studio_model: str = Field(min_length=1, max_length=200)


class OpenAIConfigUpdate(BaseModel):
    api_key: SecretStr | None = None
    model: str = Field(default="gpt-4.1-mini", pattern=r"^[A-Za-z0-9][A-Za-z0-9._:-]{0,199}$")

class SessionAIRequest(BaseModel):
    action: Literal["summary", "action_items"]
    language: Literal["zh-HK", "zh-TW", "en", "ja"] = "zh-HK"


class WsEnvelope(BaseModel):
    event: str
    event_id: str
    session_id: str | None = None
    occurred_at: datetime
    sequence: int
    payload: dict[str, Any]
