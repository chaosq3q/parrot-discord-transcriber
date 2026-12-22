import wave
from datetime import datetime, timezone
from threading import Event

from fastapi.testclient import TestClient
from pydantic import SecretStr

from parrot_caption.database import SessionLocal
from parrot_caption.main import app, runtime, settings
from parrot_caption.models import SessionRecord, SessionStatus
from parrot_caption.services.audio import AudioSegment
from parrot_caption.services.openai_client import OpenAIError
from parrot_caption.services.recordings import RecordingStore


class FakeDiscord:
    def __init__(self) -> None:
        self.leave_calls = 0

    async def leave(self) -> None:
        self.leave_calls += 1

    async def close(self) -> None:
        return None


def test_backup_survives_transcription_failure_and_respects_recording_policy(tmp_path, monkeypatch):
    class Discord(FakeDiscord):
        ready = Event()

        def voice_members(self):
            return []

        def receive_status(self):
            return {"connected": True, "listening": True}

        async def join(self, guild_id, channel_id):
            pass

    store = RecordingStore(tmp_path)
    enabled_pcm = b"\x01\x00\x02\x00" * 960
    paused_pcm = b"\x03\x00\x04\x00" * 960
    with TestClient(app) as client:
        monkeypatch.setattr(runtime, "discord", Discord())
        monkeypatch.setattr(runtime, "recordings", store)
        assert client.post(
            "/api/auth/login", json={"code": "change-this-admin-password", "role": "admin"},
        ).status_code == 200
        response = client.post("/api/sessions", json={
            "guild_id": "1", "voice_channel_id": "2", "recording_enabled": True,
        })
        assert response.status_code == 200
        session = response.json()
        session_path = f"/api/sessions/{session['id']}"
        assert runtime.recording_status(session["id"])["backup_bytes"] == 0
        assert client.get(f"{session_path}/backups").status_code == 409
        runtime._on_pcm("123", "speaker", "Speaker", None, enabled_pcm)
        # The real-time provider can fail without creating any transcript row.
        now = datetime.now(timezone.utc)
        job = runtime._make_transcription_job(AudioSegment("123", now, now, b""))
        client.portal.call(runtime._on_transcription_error, job, OpenAIError("test failure"))
        assert client.put(f"{session_path}/recording", json={"enabled": False}).status_code == 200
        runtime._on_pcm("123", "speaker", "Speaker", None, paused_pcm)
        assert client.put(f"{session_path}/recording", json={"enabled": True}).status_code == 200
        assert runtime.recording_status(session["id"])["last_write_seconds"] is None
        monkeypatch.setattr(runtime, "opted_out_discord_users", {"456"})
        runtime._on_pcm("456", "other", "Other", None, paused_pcm)
        runtime._on_pcm("123", "speaker", "Speaker", None, enabled_pcm)
        status = client.get("/api/dashboard").json()["recording_status"]
        assert status["backup_bytes"] == 44 + 2 * len(enabled_pcm)
        assert status["last_write_seconds"] is not None
        stopped = client.post(f"{session_path}/stop", json={"save_to_history": True})
        assert stopped.status_code == 200
        assert stopped.json()["recording_count"] == 0
        assert stopped.json()["recording_status"]["backup_count"] == 1
        assert not stopped.json()["recording_status"]["backup_failed"]
        assert client.get(f"{session_path}/backups").json()["files"] == {"123": status["backup_bytes"]}
        assert client.get(f"{session_path}/backups/456").status_code == 404
        monkeypatch.setattr(settings, "viewer_code", SecretStr("test-viewer"))
        assert client.post("/api/auth/login", json={"code": "test-viewer", "role": "viewer"}).is_success
        assert client.get(f"{session_path}/backups").status_code == 403
        assert client.get(f"{session_path}/backups/123").status_code == 403
        assert client.post(
            "/api/auth/login", json={"code": "change-this-admin-password", "role": "admin"},
        ).is_success
        backup = tmp_path / session["id"] / "backup"
        assert [path.name for path in backup.iterdir()] == ["discord-123.wav"]
        with wave.open(str(backup / "discord-123.wav"), "rb") as track:
            assert (track.getnchannels(), track.getframerate()) == (2, 48_000)
            assert track.readframes(track.getnframes()) == enabled_pcm * 2
        assert client.get(f"{session_path}/backups/123").content == (backup / "discord-123.wav").read_bytes()
        with (backup / "discord-123.wav").open("r+b") as track:
            track.truncate(48)
        assert client.get(f"{session_path}/backups").json() == {"files": {}, "failed": True}
        assert client.get(f"{session_path}/backups/123").status_code == 404
        assert client.delete(session_path).status_code == 204
        assert not backup.exists()


def test_backup_write_failure_is_visible(tmp_path, monkeypatch):
    store = RecordingStore(tmp_path)

    def fail(*args):
        raise OSError("test disk full")

    monkeypatch.setattr(store, "open_backup_track", fail)
    monkeypatch.setattr(runtime, "recordings", store)
    monkeypatch.setattr(runtime, "active_session_id", "abc")
    monkeypatch.setattr(runtime, "backup_enabled", True)
    monkeypatch.setattr(runtime, "flushing_audio", False)
    monkeypatch.setattr(runtime, "backup_failed", False)
    monkeypatch.setattr(runtime, "backup_tracks", {})
    monkeypatch.setattr(runtime.segmenter, "feed", lambda *args: None)
    runtime._on_pcm("123", "speaker", "Speaker", None, bytes(3840))
    status = runtime.recording_status("abc")
    assert status["backup_failed"]
    assert status["backup_bytes"] == 0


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
        assert response.json()["recording_status"]["backup_bytes"] == 0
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


def test_startup_recovers_sessions_left_open_by_previous_process():
    with SessionLocal() as db:
        record = SessionRecord(
            guild_id="recovery-test-guild",
            guild_name="Recovery Test",
            voice_channel_id="recovery-test-channel",
            voice_channel_name="Voice",
            status=SessionStatus.active,
        )
        db.add(record)
        db.commit()
        session_id = record.id

    with TestClient(app):
        pass

    with SessionLocal() as db:
        recovered = db.get(SessionRecord, session_id)
        assert recovered is not None
        assert recovered.status == SessionStatus.failed
        assert recovered.stopped_at is not None
        db.delete(recovered)
        db.commit()


def test_application_shutdown_stops_runtime_session(monkeypatch):
    fake_discord = FakeDiscord()

    async def flush_transcription() -> None:
        return None

    with TestClient(app):
        monkeypatch.setattr(runtime, "discord", fake_discord)
        monkeypatch.setattr(runtime, "flush_transcription", flush_transcription)
        with SessionLocal() as db:
            record = SessionRecord(
                guild_id="shutdown-test-guild",
                guild_name="Shutdown Test",
                voice_channel_id="shutdown-test-channel",
                voice_channel_name="Voice",
                status=SessionStatus.active,
            )
            db.add(record)
            db.commit()
            session_id = record.id
        runtime.activate_session(session_id)

    assert fake_discord.leave_calls == 1
    with SessionLocal() as db:
        stopped = db.get(SessionRecord, session_id)
        assert stopped is not None
        assert stopped.status == SessionStatus.stopped
        assert stopped.stopped_at is not None
        db.delete(stopped)
        db.commit()
