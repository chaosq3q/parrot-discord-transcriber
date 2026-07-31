import json

from parrot_caption.services.speaker_languages import SpeakerLanguageStore


def test_speaker_language_store_persists_dominant_language(tmp_path):
    path = tmp_path / "speaker-languages.json"
    store = SpeakerLanguageStore(path)

    store.record("discord-user", "en")
    store.record("discord-user", "yue")
    store.record("discord-user", "yue")

    reloaded = SpeakerLanguageStore(path)
    assert reloaded.preferred("discord-user") == "yue"
    assert reloaded.counts("discord-user") == {"en": 1, "yue": 2, "zh": 0}
    payload = json.loads(path.read_text(encoding="utf-8"))
    assert "text" not in payload["users"]["discord-user"]


def test_speaker_language_store_recovers_from_invalid_json(tmp_path):
    path = tmp_path / "speaker-languages.json"
    path.write_text("{invalid", encoding="utf-8")
    store = SpeakerLanguageStore(path)

    assert store.preferred("nobody") is None
    store.record("somebody", "zh")
    assert json.loads(path.read_text(encoding="utf-8"))["version"] == 1
