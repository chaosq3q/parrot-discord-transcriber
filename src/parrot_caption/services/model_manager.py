from __future__ import annotations

import threading
from dataclasses import dataclass
from pathlib import Path

from ..config import Settings

LOCAL_CANTONESE_MODEL_ID = "cantonese-turbo-local"
MODEL_REQUIRED_FILES = ("config.json", "model.bin", "tokenizer.json")


@dataclass(frozen=True)
class WhisperModelSpec:
    value: str
    label: str
    description: str
    download_id: str
    upstream_url: str


WHISPER_MODELS = (
    WhisperModelSpec(
        value="large-v3",
        label="Whisper Large v3",
        description="最高完整度基準",
        download_id="large-v3",
        upstream_url="https://huggingface.co/Systran/faster-whisper-large-v3",
    ),
    WhisperModelSpec(
        value="turbo",
        label="Whisper Large v3 Turbo",
        description="較快、較低延遲",
        download_id="turbo",
        upstream_url="https://huggingface.co/mobiuslabsgmbh/faster-whisper-large-v3-turbo",
    ),
    WhisperModelSpec(
        value=LOCAL_CANTONESE_MODEL_ID,
        label="粵語 Turbo 16",
        description="ylpeter 粵語微調 · 本機",
        download_id="ylpeter/faster-whisper-large-v3-turbo-cantonese-16",
        upstream_url=(
            "https://huggingface.co/ylpeter/"
            "faster-whisper-large-v3-turbo-cantonese-16"
        ),
    ),
)
MODEL_BY_ID = {item.value: item for item in WHISPER_MODELS}


def _complete_model_directory(root: Path) -> Path | None:
    root = root.expanduser()
    candidates = [root]
    reference_file = root / "refs" / "main"
    if reference_file.is_file():
        reference = reference_file.read_text(encoding="utf-8").strip()
        if reference and all(character in "0123456789abcdefABCDEF" for character in reference):
            candidates.insert(0, root / "snapshots" / reference)
    for candidate in candidates:
        if all((candidate / filename).is_file() for filename in MODEL_REQUIRED_FILES):
            return candidate.resolve()
    return None


def installed_model_path(settings: Settings, model_id: str) -> Path | None:
    if model_id not in MODEL_BY_ID:
        return None
    if model_id == LOCAL_CANTONESE_MODEL_ID:
        return _complete_model_directory(settings.whisper_cantonese_model_path)
    try:
        from faster_whisper.utils import download_model

        cached_path = download_model(model_id, local_files_only=True)
    except (ImportError, OSError, RuntimeError, ValueError):
        return None
    return _complete_model_directory(Path(cached_path))


class WhisperModelManager:
    """Tracks model installation without storing credentials or model weights in Git."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._states: dict[str, tuple[str, str | None]] = {}

    def status(self, settings: Settings, model_id: str) -> dict:
        spec = MODEL_BY_ID[model_id]
        with self._lock:
            state, error = self._states.get(model_id, ("idle", None))
        installed_path = installed_model_path(settings, model_id)
        if state != "downloading":
            state = "installed" if installed_path else ("failed" if error else "not_installed")
        return {
            "value": spec.value,
            "label": spec.label,
            "description": spec.description,
            "available": bool(installed_path),
            "installed": bool(installed_path),
            "install_status": state,
            "downloadable": True,
            "upstream_url": spec.upstream_url,
            "error_code": error,
        }

    def all_statuses(self, settings: Settings) -> list[dict]:
        return [self.status(settings, spec.value) for spec in WHISPER_MODELS]

    def download(self, settings: Settings, model_id: str) -> None:
        spec = MODEL_BY_ID.get(model_id)
        if not spec:
            return
        with self._lock:
            current, _ = self._states.get(model_id, ("idle", None))
            if current == "downloading":
                return
            self._states[model_id] = ("downloading", None)
        try:
            if installed_model_path(settings, model_id):
                with self._lock:
                    self._states[model_id] = ("installed", None)
                return
            from faster_whisper.utils import download_model

            if model_id == LOCAL_CANTONESE_MODEL_ID:
                destination = settings.whisper_cantonese_model_path.expanduser()
                destination.mkdir(parents=True, exist_ok=True)
                download_model(spec.download_id, output_dir=str(destination))
            else:
                download_model(spec.download_id)
            if not installed_model_path(settings, model_id):
                raise RuntimeError("download_completed_without_required_model_files")
        except Exception:
            with self._lock:
                self._states[model_id] = ("failed", "model_download_failed")
            return
        with self._lock:
            self._states[model_id] = ("installed", None)


whisper_model_manager = WhisperModelManager()
