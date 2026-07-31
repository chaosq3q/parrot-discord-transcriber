from datetime import datetime, timezone
from types import SimpleNamespace

from parrot_caption.config import Settings
from parrot_caption.services.audio import AudioSegment
from parrot_caption.services.transcription import (
    LOCAL_CANTONESE_MODEL_ID,
    TranscriptionJob,
    WhisperTranscriber,
    collapse_adjacent_duplicate_sentences,
    local_cantonese_model_available,
    resolve_whisper_model_source,
)


class FakeWhisper:
    def __init__(self):
        self.languages = []

    def transcribe(self, _audio, **kwargs):
        language = kwargs.get("language")
        self.languages.append(language)
        if language is None:
            return iter([SimpleNamespace(text="これはテスト", avg_logprob=-0.2)]), SimpleNamespace(
                language="ja"
            )
        return iter([SimpleNamespace(text="呢個係測試", avg_logprob=-0.1)]), SimpleNamespace(
            language=language
        )


def test_unexpected_language_retries_with_speaker_hint():
    transcriber = WhisperTranscriber(
        Settings(
            allowed_source_languages="zh,en",
            default_source_language="zh",
        )
    )
    fake = FakeWhisper()
    transcriber._model = fake
    now = datetime.now(timezone.utc)
    job = TranscriptionJob(
        priority=0,
        sequence=1,
        audio=AudioSegment("speaker", now, now, b"\0\0" * 1600),
        username="speaker",
        display_name="Speaker",
        language_hint="zh",
        previous_text="上一段係廣東話",
    )

    result = transcriber.transcribe(job)

    assert fake.languages == [None, "zh"]
    assert result.language == "zh"
    assert result.text == "呢個係測試"


def test_exact_adjacent_sentence_hallucinations_are_collapsed():
    text = "幫我修正小問題。 幫我修正小問題。 幫我修正小問題。"
    assert collapse_adjacent_duplicate_sentences(text) == "幫我修正小問題。"


def test_cantonese_stays_separate_and_history_only_biases_detection():
    allowed = {"yue", "zh", "en"}

    assert WhisperTranscriber._normalise_language("yue") == "yue"
    assert WhisperTranscriber._normalise_language("zh-TW") == "zh"
    assert (
        WhisperTranscriber._choose_language(
            "en",
            [("en", 0.62), ("yue", 0.55), ("zh", 0.08)],
            allowed,
            "yue",
        )
        == "yue"
    )
    assert (
        WhisperTranscriber._choose_language(
            "en",
            [("en", 0.92), ("yue", 0.30), ("zh", 0.05)],
            allowed,
            "yue",
        )
        == "en"
    )


def test_local_cantonese_model_resolves_huggingface_snapshot(tmp_path):
    revision = "1c5eae4bf8a6c8150207e5d4e1dd12f8a9cb9914"
    snapshot = tmp_path / "snapshots" / revision
    snapshot.mkdir(parents=True)
    refs = tmp_path / "refs"
    refs.mkdir()
    (refs / "main").write_text(revision, encoding="utf-8")
    for filename in ("config.json", "model.bin", "tokenizer.json"):
        (snapshot / filename).write_bytes(b"test")

    settings = Settings(
        whisper_model=LOCAL_CANTONESE_MODEL_ID,
        whisper_cantonese_model_path=tmp_path,
    )

    assert resolve_whisper_model_source(settings) == str(snapshot.resolve())
    assert local_cantonese_model_available(settings)


def test_local_cantonese_model_rejects_incomplete_directory(tmp_path):
    settings = Settings(
        whisper_model=LOCAL_CANTONESE_MODEL_ID,
        whisper_cantonese_model_path=tmp_path,
    )

    assert not local_cantonese_model_available(settings)
