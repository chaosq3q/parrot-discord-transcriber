from fastapi.testclient import TestClient
from sqlalchemy import delete

from parrot_caption.database import SessionLocal
from parrot_caption.main import app, settings
from parrot_caption.models import ApiUsageEvent


def test_admin_can_read_usage_summary_and_paged_metadata_events():
    with TestClient(app) as client:
        login = client.post(
            "/api/auth/login",
            json={
                "code": settings.admin_password.get_secret_value(),
                "role": "admin",
            },
        )
        assert login.status_code == 200
        with SessionLocal() as db:
            db.add(
                ApiUsageEvent(
                    provider="api-test-provider",
                    operation="translation",
                    status="success",
                    source_characters=17,
                    request_characters=17,
                    response_characters=29,
                    request_bytes=30,
                    response_bytes=40,
                    latency_ms=91,
                )
            )
            db.commit()

        summary = client.get("/api/usage/summary")
        assert summary.status_code == 200
        assert summary.json()["requests"] >= 1

        events = client.get(
            "/api/usage/events",
            params={"provider": "api-test-provider", "limit": 10},
        )
        assert events.status_code == 200
        payload = events.json()
        assert len(payload) == 1
        assert payload[0]["source_characters"] == 17
        assert payload[0]["response_characters"] == 29
        assert "request_text" not in payload[0]
        assert "response_text" not in payload[0]

        with SessionLocal() as db:
            db.execute(
                delete(ApiUsageEvent).where(
                    ApiUsageEvent.provider == "api-test-provider"
                )
            )
            db.commit()


def test_viewer_cannot_read_usage_ledger():
    with TestClient(app) as client:
        login = client.post(
            "/api/auth/login",
            json={
                "code": settings.viewer_code.get_secret_value(),
                "role": "viewer",
            },
        )
        assert login.status_code == 200
        assert client.get("/api/usage/events").status_code == 403
