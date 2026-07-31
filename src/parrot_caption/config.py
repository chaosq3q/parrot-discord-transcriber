from functools import lru_cache
from pathlib import Path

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


@lru_cache
def get_settings() -> Settings:
    return Settings()
