from fastapi.testclient import TestClient

from parrot_caption.database import SessionLocal
from parrot_caption.main import app, runtime
from parrot_caption.models import SessionRecord, SessionStatus


class FakeDiscord:
    def __init__(self) -> None:
        self.leave_calls = 0

    async def leave(self) -> None:
        self.leave_calls += 1

    async def close(self) -> None:
        return None


def test_stop_leaves_discord_and_can_discard_history(monkeypatch):
    fake_discord = FakeDiscord()

    async def flush_transcription() -> None:
        return None

    with TestClient(app) as client:
        login = client.post(
            "/api/auth/login",
            json={"code": "change-this-admin-password", "role": "admin"},
        )
        assert login.status_code == 200
        monkeypatch.setattr(runtime, "discord", fake_discord)
        monkeypatch.setattr(runtime, "flush_transcription", flush_transcription)

        with SessionLocal() as db:
            saved = SessionRecord(
                guild_id="stop-test-guild",
                guild_name="Stop Test",
                voice_channel_id="stop-test-channel",
                voice_channel_name="Voice",
                status=SessionStatus.active,
            )
            discarded = SessionRecord(
                guild_id="discard-test-guild",
                guild_name="Discard Test",
                voice_channel_id="discard-test-channel",
                voice_channel_name="Voice",
                status=SessionStatus.active,
            )
            db.add_all([saved, discarded])
            db.commit()
            saved_id = saved.id
            discarded_id = discarded.id

        response = client.post(
            f"/api/sessions/{saved_id}/stop",
            json={"save_to_history": True},
        )
        assert response.status_code == 200
        assert response.json()["status"] == "stopped"
        assert fake_discord.leave_calls == 1

        response = client.post(
            f"/api/sessions/{discarded_id}/stop",
            json={"save_to_history": False},
        )
        assert response.status_code == 200
        assert response.json() == {
            "status": "discarded",
            "session_id": discarded_id,
        }
        assert fake_discord.leave_calls == 2

        with SessionLocal() as db:
            saved = db.get(SessionRecord, saved_id)
            discarded = db.get(SessionRecord, discarded_id)
            assert saved is not None
            assert saved.status == SessionStatus.stopped
            assert discarded is None
            db.delete(saved)
            db.commit()
