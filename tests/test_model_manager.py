from parrot_caption.config import Settings
from parrot_caption.services.model_manager import (
    LOCAL_CANTONESE_MODEL_ID,
    WhisperModelManager,
    installed_model_path,
)


def _write_minimal_model(path):
    path.mkdir(parents=True)
    for filename in ("config.json", "model.bin", "tokenizer.json"):
        (path / filename).write_bytes(b"test")


def test_cantonese_model_status_uses_portable_configured_directory(tmp_path):
    model_path = tmp_path / "cantonese"
    _write_minimal_model(model_path)
    settings = Settings(whisper_cantonese_model_path=model_path)
    manager = WhisperModelManager()

    assert installed_model_path(settings, LOCAL_CANTONESE_MODEL_ID) == model_path.resolve()
    status = manager.status(settings, LOCAL_CANTONESE_MODEL_ID)
    assert status["installed"] is True
    assert status["install_status"] == "installed"
    assert status["downloadable"] is True


def test_incomplete_cantonese_model_is_reported_as_not_installed(tmp_path):
    model_path = tmp_path / "incomplete"
    model_path.mkdir()
    (model_path / "config.json").write_text("{}", encoding="utf-8")
    settings = Settings(whisper_cantonese_model_path=model_path)

    status = WhisperModelManager().status(settings, LOCAL_CANTONESE_MODEL_ID)

    assert status["installed"] is False
    assert status["install_status"] == "not_installed"


def test_failed_model_download_can_be_retried(tmp_path, monkeypatch):
    settings = Settings(whisper_cantonese_model_path=tmp_path / "cantonese")
    manager = WhisperModelManager()

    def fail_download(*_args, **_kwargs):
        raise RuntimeError("offline")

    monkeypatch.setattr("faster_whisper.utils.download_model", fail_download)
    manager.download(settings, LOCAL_CANTONESE_MODEL_ID)

    failed = manager.status(settings, LOCAL_CANTONESE_MODEL_ID)
    assert failed["install_status"] == "failed"
    assert failed["error_code"] == "model_download_failed"
