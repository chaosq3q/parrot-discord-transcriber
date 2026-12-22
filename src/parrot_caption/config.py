from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_prefix="PARROT_",
        case_sensitive=False,
        extra="ignore",
    )

    env: str = "development"
    host: str = "127.0.0.1"
    port: int = 8765
    viewer_code: SecretStr = SecretStr("dev-viewer")
    admin_password: SecretStr = SecretStr("dev-admin")
    session_secret: SecretStr = SecretStr("development-only-change-me")
    discord_token: SecretStr | None = None
    database_url: str = "sqlite:///./data/database/parrot.db"
    lm_studio_url: str = "http://127.0.0.1:1234"
    lm_studio_model: str = "qwen3.5-2b"
    translation_provider: str = "lm_studio"
    azure_translator_key: SecretStr | None = None
    azure_translator_region: str = "eastasia"
    azure_translator_endpoint: str = "https://api.cognitive.microsofttranslator.com"
    google_translate_api_key: SecretStr | None = None
    openai_api_key: SecretStr | None = None
    openai_model: str = "gpt-4.1-mini"
    openai_translation_model: str = "gpt-6-luna"
    transcription_provider: Literal["whisper", "openai", "personal-qwen"] = "whisper"
    openai_transcription_model: Literal["gpt-live-transcribe", "gpt-transcribe"] = "gpt-live-transcribe"
    openai_realtime_delay: Literal["minimal", "low", "medium", "high", "xhigh"] = "low"
    qwen_python: Path = Path(".venv-qwen/Scripts/python.exe")
    qwen_model_path: Path = Path("models/personal-qwen")
    whisper_model: str = "large-v3"
    whisper_cantonese_model_path: Path = Field(
        default=Path("models/faster-whisper-large-v3-turbo-cantonese-16")
    )
    whisper_compute_type: str = "int8_float16"
    enable_whisper: bool = False
    enable_discord: bool = False
    retention_days: int = 30
    min_segment_ms: int = 1_000
    translation_silence_ms: int = 3_000
    end_silence_ms: int = 10_000
    max_segment_ms: int = 30_000
    realtime_max_segment_ms: int = 120_000
    segment_overlap_ms: int = 300
    provisional_interval_ms: int = 1_500
    translation_concurrency: int = Field(default=2, ge=1, le=4)
    translation_warmup: bool = True
    allowed_source_languages: str = "yue,zh,en"
    default_source_language: str = "yue"
    speaker_language_history_path: Path = Field(
        default=Path("data/speaker_languages.json")
    )
    min_free_vram_mb: int = 2_500
    debug_recording: bool = False
    recordings_path: Path = Field(default=Path("data/recordings"))
    web_dist: Path = Field(default=Path("apps/web/dist"))

    @property
    def secure_cookies(self) -> bool:
        return self.env == "production"

    @property
    def transcription_enabled(self) -> bool:
        return self.transcription_provider in ("openai", "personal-qwen") or self.enable_whisper

    @property
    def transcription_model(self) -> str:
        if self.transcription_provider == "personal-qwen":
            return "Personal Qwen3-ASR-0.6B · CUDA Graph"
        return (
            self.openai_transcription_model
            if self.transcription_provider == "openai"
            else self.whisper_model
        )

    @property
    def realtime_transcription(self) -> bool:
        return self.transcription_provider == "openai" and self.openai_transcription_model == "gpt-live-transcribe"


@lru_cache
def get_settings() -> Settings:
    return Settings()
