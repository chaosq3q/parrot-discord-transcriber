from collections.abc import Generator
import os

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

# Tests must never connect the user's real Discord bot or load the production
# Whisper model, even when the local .env enables both services.
os.environ["PARROT_ENABLE_DISCORD"] = "false"
os.environ["PARROT_ENABLE_WHISPER"] = "false"
os.environ["PARROT_TRANSLATION_PROVIDER"] = "lm_studio"
os.environ["PARROT_LM_STUDIO_URL"] = "http://127.0.0.1:9"
os.environ["PARROT_GOOGLE_TRANSLATE_API_KEY"] = ""
os.environ["PARROT_AZURE_TRANSLATOR_KEY"] = ""
os.environ["PARROT_OPENAI_API_KEY"] = ""
os.environ["PARROT_OPENAI_MODEL"] = "gpt-4.1-mini"
os.environ["PARROT_TRANSCRIPTION_PROVIDER"] = "whisper"
os.environ["PARROT_OPENAI_TRANSCRIPTION_MODEL"] = "gpt-transcribe"
os.environ["PARROT_TRANSLATION_WARMUP"] = "false"
os.environ["PARROT_DATABASE_URL"] = "sqlite://"

from parrot_caption.database import Base  # noqa: E402


@pytest.fixture()
def db() -> Generator[Session, None, None]:
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        yield session
    Base.metadata.drop_all(engine)
