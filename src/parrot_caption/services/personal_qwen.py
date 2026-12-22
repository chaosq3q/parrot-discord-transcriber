"""ChatCaption rolling segments -> persistent local GPU worker."""
import base64
import json
import os
from pathlib import Path
import subprocess

from ..config import Settings
from .transcription import TranscriptionJob, TranscriptionResult

WORKER = Path(__file__).resolve().parents[3] / "scripts/rstt_qwen_sidecar.py"
LANGUAGES = {"yue": "Cantonese", "zh": "Chinese", "en": "English"}


class PersonalQwen:
    def __init__(self, settings: Settings):
        self.settings = settings
        self.process = None

    def read(self):
        line = self.process.stdout.readline()
        if not line:
            raise RuntimeError("Personal Qwen worker exited")
        result = json.loads(line)
        if result["type"] == "error":
            raise RuntimeError(result["message"])
        return result

    def load(self):
        if self.process and self.process.poll() is None:
            return
        self.process = subprocess.Popen(
            [str(self.settings.qwen_python.resolve()), "-u", str(WORKER),
             "--model-id", str(self.settings.qwen_model_path.resolve()),
             "--device", "cuda", "--dtype", "bfloat16", "--max-new-tokens", "2048",
             "--personal-graph"],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding="utf-8",
            env={**os.environ, "HF_HUB_OFFLINE": "1", "TRANSFORMERS_VERBOSITY": "error"},
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        try:
            if self.read()["type"] != "ready":
                raise RuntimeError("Invalid Qwen startup response")
        except Exception:
            self.unload()
            raise

    def unload(self):
        proc = self.process
        self.process = None
        if proc:
            if proc.poll() is None:
                proc.terminate()
            proc.wait()
            proc.stdin.close()
            proc.stdout.close()

    def transcribe(self, job: TranscriptionJob) -> TranscriptionResult:
        self.load()
        language = job.language_hint or self.settings.default_source_language
        payload = {
            "protocol_version": 1, "type": "transcribe", "request_id": str(job.sequence),
            "sample_rate": 16000, "audio_encoding": "pcm_s16le_base64",
            "audio": base64.b64encode(job.audio.pcm_16khz_mono).decode("ascii"),
            "language": LANGUAGES.get(language),
        }
        self.process.stdin.write(json.dumps(payload) + chr(10))
        self.process.stdin.flush()
        result = self.read()
        if result["type"] != "result" or result["request_id"] != payload["request_id"]:
            raise RuntimeError("Unexpected Qwen response")
        code = next((k for k, v in LANGUAGES.items() if v == result["language"]), language)
        return TranscriptionResult(job, result["text"], code, None, result["latency_ms"])
