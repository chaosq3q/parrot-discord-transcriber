from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from parrot_caption.database import SessionLocal
from parrot_caption.main import app
from parrot_caption.models import SegmentStatus, SessionRecord, SessionStatus
from parrot_caption.schemas import SegmentCreate
from parrot_caption.services.segments import create_segment


def test_manual_correction_preserves_raw_whisper_and_glossary_is_idempotent():
    with TestClient(app) as client:
        login = client.post(
            "/api/auth/login",
            json={"code": "change-this-admin-password", "role": "admin"},
        )
        assert login.status_code == 200
        with SessionLocal() as db:
            record = SessionRecord(
                guild_id="caption-control-guild",
                guild_name="Test Guild",
                voice_channel_id="caption-control-channel",
                voice_channel_name="Voice",
                status=SessionStatus.stopped,
            )
            db.add(record)
            db.commit()
            now = datetime.now(timezone.utc)
            segment = create_segment(
                db,
                SegmentCreate(
                    session_id=record.id,
                    discord_user_id="caption-control-user",
                    display_name="Speaker",
                    sequence_number=1,
                    raw_text="Whispr raw text",
                    audio_started_at=now,
                    audio_ended_at=now + timedelta(seconds=1),
                    status=SegmentStatus.final,
                ),
            )
            segment_id = segment.id
            session_id = record.id

        corrected = client.patch(
            f"/api/segments/{segment_id}/correction",
            json={"corrected_text": "Whisper corrected text"},
        )
        assert corrected.status_code == 200
        assert corrected.json()["raw_text"] == "Whispr raw text"
        assert corrected.json()["corrected_text"] == "Whisper corrected text"
        assert corrected.json()["revision"] == 2

        first = client.post(
            "/api/glossary",
            json={
                "segment_id": segment_id,
                "source_term": "Whispr",
                "preferred_translation": "Whisper",
                "language": "en",
            },
        )
        second = client.post(
            "/api/glossary",
            json={
                "segment_id": segment_id,
                "source_term": "Whispr",
                "preferred_translation": "OpenAI Whisper",
                "language": "en",
            },
        )
        assert first.status_code == 200
        assert second.status_code == 200
        assert first.json()["id"] == second.json()["id"]
        assert second.json()["preferred_translation"] == "OpenAI Whisper"

        with SessionLocal() as db:
            record = db.get(SessionRecord, session_id)
            db.delete(record)
            db.commit()
