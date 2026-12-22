import json
from datetime import datetime, timedelta, timezone

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from parrot_caption.auth import COOKIE_NAME, make_cookie
from parrot_caption.config import Settings
from parrot_caption.database import SessionLocal
from parrot_caption import main
from parrot_caption.models import SegmentStatus, SessionRecord, SessionStatus
from parrot_caption.schemas import SegmentCreate
from parrot_caption.services.api_usage import ApiUsageTracker
from parrot_caption.services.openai_client import OpenAIClient, OpenAIError
from parrot_caption.services.segments import create_segment
from parrot_caption.services.translation import translation_client, translation_identity
from parrot_caption.services.transcription import OpenAITranscriber, WhisperTranscriber

TEST_KEY = "test-openai-credential-for-offline-tests"


def response_body(text, **overrides):
    return {
        "status": "completed",
        "output": [{"type": "message", "content": [{"type": "output_text", "text": text}]}],
        "usage": {"input_tokens": 17, "output_tokens": 9, "total_tokens": 26},
        **overrides,
    }


async def test_responses_request_and_token_usage_never_record_credentials(db):
    tracker = ApiUsageTracker(lambda: db)

    def handle(request):
        assert str(request.url) == "https://api.openai.com/v1/responses"
        assert request.headers["Authorization"] == f"Bearer {TEST_KEY}"
        payload = json.loads(request.content)
        assert payload["store"] is False
        assert payload["model"] == "gpt-4.1-mini"
        assert "reasoning" not in payload
        assert TEST_KEY not in request.content.decode()
        return httpx.Response(200, json=response_body("Summary"))

    async with httpx.AsyncClient(transport=httpx.MockTransport(handle)) as http:
        result = await OpenAIClient(
            Settings(openai_api_key=TEST_KEY), http, tracker,
        ).generate("Summarise", "Private transcript", operation="summary")
    assert result == "Summary"
    record = tracker.queue.get_nowait()
    assert (record.prompt_tokens, record.completion_tokens, record.total_tokens) == (17, 9, 26)
    assert record.provider == "openai"
    assert TEST_KEY not in repr(record)
    assert "Private transcript" not in repr(record)


@pytest.mark.parametrize("status,message", [(401, "rejected"), (429, "quota"), (404, "model not found")])
async def test_openai_errors_are_actionable_and_do_not_echo_provider_body(status, message):
    async with httpx.AsyncClient(transport=httpx.MockTransport(
        lambda _: httpx.Response(status, json={"error": {"message": TEST_KEY}}),
    )) as http:
        with pytest.raises(OpenAIError, match=message) as error:
            await OpenAIClient(Settings(openai_api_key=TEST_KEY), http).generate(
                "Test", "Input", operation="configuration_test",
            )
    assert TEST_KEY not in str(error.value)


async def test_incomplete_response_is_not_presented_as_finished_summary():
    async with httpx.AsyncClient(transport=httpx.MockTransport(
        lambda _: httpx.Response(200, json=response_body("Partial", status="incomplete")),
    )) as http:
        with pytest.raises(OpenAIError, match="complete text response"):
            await OpenAIClient(Settings(openai_api_key=TEST_KEY), http).generate(
                "Test", "Input", operation="summary",
            )


@pytest.mark.parametrize("model,reasoning", [("gpt-6-luna", {"effort": "none"}), ("gpt-4.1", None)])
async def test_openai_translation_uses_schema_glossary_and_separate_cache_identity(model, reasoning):
    expected = {"translated_text": "Hello", "detected_source_language": "yue", "uncertain_terms": []}
    tracker = ApiUsageTracker(lambda: None)

    def handle(request):
        payload = json.loads(request.content)
        assert payload["model"] == model
        assert payload.get("reasoning") == reasoning
        assert payload["text"]["format"]["strict"] is True
        source = json.loads(payload["input"])
        assert source["glossary"] == ["鸚鵡 => Parrot"]
        assert source["target_language"] == "English"
        return httpx.Response(200, json=response_body(json.dumps(expected)))

    settings = Settings(translation_provider="openai", openai_api_key=TEST_KEY, openai_translation_model=model)
    async with httpx.AsyncClient(transport=httpx.MockTransport(handle)) as http:
        result = await translation_client(settings, http, tracker).translate(
            "你好", "en", source_language="yue", glossary=["鸚鵡 => Parrot"],
        )
    assert result == expected
    assert translation_identity(settings) == (model, "openai-responses")
    assert tracker.queue.get_nowait().model_name == model


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(main.settings, "openai_api_key", None)
    monkeypatch.setattr(main.settings, "openai_model", "gpt-4.1-mini")
    monkeypatch.setattr(main.settings, "openai_translation_model", "gpt-6-luna")
    monkeypatch.setattr(main.settings, "transcription_provider", "whisper")
    monkeypatch.setattr(main.settings, "enable_whisper", False)
    monkeypatch.setattr(main.settings, "openai_transcription_model", "gpt-transcribe")
    monkeypatch.setattr(main.settings, "openai_realtime_delay", "low")
    monkeypatch.setattr(main.runtime, "transcription_ready", False)
    monkeypatch.setattr(main.runtime.segmenter, "end_silence_ms", main.runtime.segmenter.end_silence_ms)
    monkeypatch.setattr(main.runtime.segmenter, "max_segment_ms", main.runtime.segmenter.max_segment_ms)
    monkeypatch.setattr(main.runtime.segmenter, "min_segment_ms", main.runtime.segmenter.min_segment_ms)
    monkeypatch.setattr(main.runtime.segmenter, "provisional_interval_ms", main.runtime.segmenter.provisional_interval_ms)
    monkeypatch.setattr(main.runtime.transcription, "transcriber", main.runtime.transcription.transcriber)
    with TestClient(main.app) as value:
        value.cookies.set(COOKIE_NAME, make_cookie("admin", main.settings))
        yield value


def test_openai_config_verifies_before_saving_preserves_key_and_supports_removal(client, monkeypatch):
    writes = []
    monkeypatch.setattr(main, "update_env", lambda values: writes.append(values))

    async def generate(self, *_args, **_kwargs):
        assert self.settings.openai_api_key.get_secret_value() == TEST_KEY
        return "OK"

    monkeypatch.setattr(OpenAIClient, "generate", generate)
    saved = client.put("/api/config/openai", json={"api_key": TEST_KEY, "model": "gpt-4.1-mini"})
    assert saved.status_code == 200
    assert saved.json() == {"configured": True, "model": "gpt-4.1-mini"}
    assert writes[-1]["PARROT_OPENAI_API_KEY"] == TEST_KEY
    assert TEST_KEY not in client.get("/api/config/openai").text
    assert TEST_KEY not in client.get("/api/config/models").text
    assert client.put("/api/config/openai", json={"model": "gpt-4.1"}).status_code == 200
    assert "PARROT_OPENAI_API_KEY" not in writes[-1]
    assert main.settings.openai_api_key.get_secret_value() == TEST_KEY
    assert client.delete("/api/config/openai").json()["configured"] is False
    assert writes[-1] == {"PARROT_OPENAI_API_KEY": ""}


def test_failed_verification_keeps_previous_configuration(client, monkeypatch):
    monkeypatch.setattr(main.settings, "openai_api_key", SecretStr(TEST_KEY))
    writes = []
    monkeypatch.setattr(main, "update_env", lambda values: writes.append(values))

    async def fail(*_args, **_kwargs):
        raise OpenAIError("OpenAI rejected this API key.")

    monkeypatch.setattr(OpenAIClient, "generate", fail)
    response = client.put("/api/config/openai", json={"api_key": "invalid-replacement-credential"})
    assert response.status_code == 422
    assert not writes
    assert main.settings.openai_api_key.get_secret_value() == TEST_KEY


def test_openai_endpoints_require_administrator(client):
    client.cookies.set(COOKIE_NAME, make_cookie("viewer", main.settings))
    for method, path, body in [
        ("GET", "/api/config/openai", None),
        ("PUT", "/api/config/openai", {"api_key": TEST_KEY}),
        ("DELETE", "/api/config/openai", None),
        ("POST", "/api/sessions/missing/ai", {"action": "summary"}),
    ]:
        assert client.request(method, path, json=body).status_code == 403


def test_model_and_key_reject_multiline_env_values(client):
    assert client.put("/api/config/openai", json={"model": "model\nOTHER=value"}).status_code == 422
    rejected = client.put("/api/config/openai", json={"api_key": TEST_KEY + "\n"})
    assert rejected.status_code == 422
    assert TEST_KEY not in rejected.text


def test_translation_model_can_be_saved_independently(client, monkeypatch):
    monkeypatch.setattr(main.settings, "openai_api_key", SecretStr(TEST_KEY))
    monkeypatch.setattr(main.settings, "translation_provider", "lm_studio")
    writes = []
    monkeypatch.setattr(main, "update_env", lambda values: writes.append(values))

    async def generate(self, *_args, **kwargs):
        assert kwargs["model"] == "gpt-4.1"
        return json.dumps({"translated_text": "Bonjour", "detected_source_language": "en", "uncertain_terms": []})

    monkeypatch.setattr(OpenAIClient, "generate", generate)
    body = client.get("/api/config/models").json()
    assert body["openai_translation_model"] == "gpt-6-luna"
    body.update(translation_provider="openai", openai_translation_model="gpt-4.1")
    response = client.put("/api/config/models", json=body)
    assert response.status_code == 200
    assert response.json()["openai_translation_model"] == "gpt-4.1"
    assert writes[-1]["PARROT_OPENAI_TRANSLATION_MODEL"] == "gpt-4.1"
    assert client.get("/api/dashboard").json()["translation_model"] == "gpt-4.1"
    assert client.get("/api/config/openai").json()["model"] == "gpt-4.1-mini"


@pytest.mark.parametrize("model", ["gpt-transcribe", "gpt-live-transcribe"])
def test_openai_transcription_selection_needs_neither_whisper_nor_lm_studio(client, monkeypatch, model):
    monkeypatch.setattr(main.settings, "openai_api_key", SecretStr(TEST_KEY))
    writes = []
    monkeypatch.setattr(main, "update_env", lambda values: writes.append(values))

    def unexpected(*_args, **_kwargs):
        raise AssertionError("Local Whisper must not be loaded or checked for OpenAI transcription")

    monkeypatch.setattr(WhisperTranscriber, "load", unexpected)
    monkeypatch.setattr(main, "installed_model_path", unexpected)
    body = client.get("/api/config/models").json()
    body.update(transcription_provider="openai", whisper_enabled=False, openai_transcription_model=model)
    response = client.put("/api/config/models", json=body)
    assert response.status_code == 200
    assert response.json()["transcription_provider"] == "openai"
    assert isinstance(main.runtime.transcription.transcriber, OpenAITranscriber)
    assert main.runtime.segmenter.end_silence_ms == (main.settings.end_silence_ms if model == "gpt-live-transcribe" else 1000)
    assert main.runtime.segmenter.max_segment_ms == (main.settings.realtime_max_segment_ms if model == "gpt-live-transcribe" else 8000)
    assert writes[-1]["PARROT_TRANSCRIPTION_PROVIDER"] == "openai"
    dashboard = client.get("/api/dashboard").json()
    assert dashboard["transcription_model"] == model
    assert dashboard["transcription_mode"] == ("realtime" if model == "gpt-live-transcribe" else "phrase")
    assert dashboard["translation_model"] == main.settings.lm_studio_model
    assert dashboard["transcription_ready"] is True
    assert dashboard["whisper_ready"] is False


async def test_audio_api_sends_wav_and_multilingual_hints_without_text_model(db):
    tracker = ApiUsageTracker(lambda: db)

    def handle(request):
        body = request.content
        assert str(request.url).endswith("/audio/transcriptions")
        assert b'gpt-transcribe' in body
        assert body.count(b'name="languages[]"') == 3
        assert b'cmn' in body and b'yue' in body and b'en' in body
        assert b'filename="speech.wav"' in body
        assert b'RIFF' in body
        assert TEST_KEY.encode() not in body
        return httpx.Response(200, json={
            "text": "呢個係 OpenAI 測試。", "languages": [{"code": "yue"}],
            "usage": {"input_tokens": 10, "output_tokens": 4, "total_tokens": 14},
        })

    async with httpx.AsyncClient(transport=httpx.MockTransport(handle)) as http:
        result = await OpenAIClient(Settings(openai_api_key=TEST_KEY), http, tracker).transcribe_audio(
            WhisperTranscriber._wav_bytes(b"\0\0" * 16000), session_id="audio-session",
        )
    assert result.text == "呢個係 OpenAI 測試。"
    assert result.languages[0].code == "yue"
    usage = tracker.queue.get_nowait()
    assert usage.operation == "transcription"
    assert usage.session_id == "audio-session"
    assert usage.total_tokens == 14
    assert "呢個係" not in repr(usage)


async def test_openai_discards_rolling_previews_before_any_upload(monkeypatch):
    import asyncio
    from parrot_caption.main import Runtime
    from parrot_caption.services.audio import AudioSegment

    runtime = Runtime(Settings(transcription_provider="openai", openai_api_key=TEST_KEY))
    runtime.loop = asyncio.get_running_loop()
    runtime.active_session_id = "preview-test"
    calls = []

    async def enqueue(job):
        calls.append(job)

    monkeypatch.setattr(runtime.transcription, "put", enqueue)
    now = datetime.now(timezone.utc)
    runtime._on_audio_segment(AudioSegment("user", now, now, b"\0\0", provisional=True))
    await asyncio.sleep(0)
    assert calls == []
    runtime._on_audio_segment(AudioSegment("user", now, now, b"\0\0", provisional=False))
    await asyncio.sleep(0)
    await asyncio.sleep(0)
    assert len(calls) == 1
    assert calls[0].session_id == "preview-test"


@pytest.mark.parametrize("action", ["summary", "action_items"])
def test_session_analysis_uses_all_final_captions_and_corrections(client, monkeypatch, action):
    monkeypatch.setattr(main.settings, "openai_api_key", SecretStr(TEST_KEY))
    sent = []

    async def generate(self, instructions, text, **kwargs):
        sent.append((instructions, text, kwargs))
        return "• Review the release."

    monkeypatch.setattr(OpenAIClient, "generate", generate)
    with SessionLocal() as db:
        record = SessionRecord(
            guild_id="ai-guild", guild_name="Test guild",
            voice_channel_id="ai-channel", voice_channel_name="Test voice",
            status=SessionStatus.stopped,
        )
        db.add(record)
        db.commit()
        session_id = record.id
        now = datetime.now(timezone.utc)
        for i in range(33):
            segment = create_segment(db, SegmentCreate(
                session_id=session_id, discord_user_id="ai-speaker", display_name="Alex",
                sequence_number=i + 1, raw_text=f"Caption {i}",
                audio_started_at=now + timedelta(seconds=i * 2),
                audio_ended_at=now + timedelta(seconds=i * 2 + 1),
                status=SegmentStatus.provisional if i == 32 else SegmentStatus.final,
            ))
            if i == 0:
                segment.corrected_text = "Corrected opening"
                db.commit()
        try:
            result = client.post(f"/api/sessions/{session_id}/ai", json={"action": action, "language": "zh-HK"})
            assert result.status_code == 200
            assert result.json()["segment_count"] == 32
            assert "Corrected opening" in sent[0][1]
            assert "Caption 0" not in sent[0][1]
            assert "Caption 31" in sent[0][1]
            assert "Caption 32" not in sent[0][1]
            assert "Cantonese" in sent[0][0]
            assert sent[0][2]["operation"] == action
            assert sent[0][2]["usage_context"]["session_id"] == session_id
        finally:
            db.delete(db.get(SessionRecord, session_id))
            db.commit()
