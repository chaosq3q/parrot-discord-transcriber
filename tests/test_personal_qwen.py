import base64
import io
import json
from datetime import datetime, timezone
from unittest.mock import Mock

from parrot_caption.config import Settings
from parrot_caption.services.audio import AudioSegment
from parrot_caption.services.personal_qwen import PersonalQwen
from parrot_caption.services.transcription import TranscriptionJob, make_transcriber


def test_personal_rolling_and_final_reuse_worker(monkeypatch):
    config = Settings(transcription_provider="personal-qwen", enable_whisper=False,
                      default_source_language="yue")
    assert config.transcription_enabled and not config.realtime_transcription
    engine = make_transcriber(config)
    assert isinstance(engine, PersonalQwen)
    proc = Mock()
    proc.poll.return_value = None
    proc.stdin = io.StringIO()
    response = dict(type="result", request_id="7", language="Cantonese", latency_ms=180)
    proc.stdout = io.StringIO(chr(10).join(json.dumps(x) for x in [
        {"type": "ready"}, dict(response, text="我我"), dict(response, text="我我 test")
    ]))
    start = Mock(return_value=proc)
    monkeypatch.setattr("parrot_caption.services.personal_qwen.subprocess.Popen", start)
    now = datetime.now(timezone.utc)
    for provisional, pcm in [(True, bytes(320)), (False, bytes(640))]:
        audio = AudioSegment("speaker", now, now, pcm, provisional)
        result = engine.transcribe(TranscriptionJob(int(provisional), 7, audio, None, "speaker"))
        assert result.job.audio is audio and result.language == "yue"
        assert result.text == ("我我" if provisional else "我我 test")
        request = json.loads(proc.stdin.getvalue().splitlines()[-1])
        assert request["language"] == "Cantonese"
        assert base64.b64decode(request["audio"]) == pcm
    start.assert_called_once()
    engine.unload()
    proc.terminate.assert_called_once()
