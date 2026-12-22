from fastapi.testclient import TestClient
from sqlalchemy import func, select

from parrot_caption.database import SessionLocal
from parrot_caption.main import app, runtime, settings
from parrot_caption.models import SystemEvent
from parrot_caption.services.translation import LMStudioClient


def test_liveness_endpoint():
    with TestClient(app) as client:
        response = client.get("/api/health/live")
        assert response.status_code == 200
        assert response.json() == {"status": "live"}


def test_login_dashboard_and_production_frontend(monkeypatch, tmp_path):
    # Dashboard availability must not depend on locally downloaded model weights.
    model_path = tmp_path / "cantonese-model"
    model_path.mkdir()
    for filename in ("config.json", "model.bin", "tokenizer.json"):
        (model_path / filename).write_bytes(b"test")
    monkeypatch.setattr(settings, "whisper_cantonese_model_path", model_path)
    with TestClient(app) as client:
        login = client.post(
            "/api/auth/login",
            json={"code": "change-this-admin-password", "role": "admin"},
        )
        assert login.status_code == 200
        dashboard = client.get("/api/dashboard")
        assert dashboard.status_code == 200
        assert dashboard.json()["lm_studio_model"] == "qwen3.5-2b"
        model_config = client.get("/api/config/models")
        assert model_config.status_code == 200
        cantonese = next(
            option
            for option in model_config.json()["whisper_models"]
            if option["value"] == "cantonese-turbo-local"
        )
        assert cantonese["label"] == "粵語 Turbo 16"
        assert cantonese["available"] is True
        home = client.get("/")
        assert home.status_code == 200
        assert "Parrot" in home.text


def test_runtime_can_restart_without_cross_event_loop_failures():
    with TestClient(app):
        pass
    with TestClient(app):
        pass

    with SessionLocal() as db:
        failures = db.scalar(
            select(func.count(SystemEvent.id)).where(
                SystemEvent.message.contains("bound to a different event loop")
            )
        )
    assert failures == 0


def test_readiness_does_not_probe_unselected_lm_studio(monkeypatch):
    original_provider = settings.translation_provider
    settings.translation_provider = "google"

    async def unexpected_models_call(*_args, **_kwargs):
        raise AssertionError("unselected LM Studio must not be probed")

    monkeypatch.setattr(LMStudioClient, "models", unexpected_models_call)
    try:
        with TestClient(app) as client:
            first = client.get("/api/health/ready")
            second = client.get("/api/health/ready")
        assert first.status_code == 200
        assert second.status_code == 200
        assert first.json()["lm_studio"] == "not_selected"
    finally:
        settings.translation_provider = original_provider
        runtime.settings.translation_provider = original_provider
