from pathlib import Path
import wave

import pytest

from parrot_caption.services.recordings import RecordingClip, RecordingStore


def test_recording_store_falls_back_to_browser_playable_wav_and_deletes(tmp_path):
    store = RecordingStore(tmp_path / "recordings", ffmpeg="missing-ffmpeg-for-test")
    session_id = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
    segment_id = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb"

    saved = store.save(session_id, segment_id, b"\0\0" * 16_000)
    path = store.resolve(saved.relative_path)

    assert saved.mime_type == "audio/wav"
    assert saved.codec == "pcm_s16le"
    assert saved.duration_ms == 1_000
    assert path.is_file()
    assert path.read_bytes().startswith(b"RIFF")

    store.delete_session(session_id)
    assert not path.exists()


def test_recording_store_rejects_paths_outside_its_root(tmp_path):
    store = RecordingStore(tmp_path / "recordings")
    outside = Path("..") / "private.wav"

    with pytest.raises(ValueError):
        store.resolve(str(outside))


def test_recording_store_builds_complete_timeline_wav(tmp_path):
    store = RecordingStore(tmp_path / "recordings", ffmpeg="missing-ffmpeg-for-test")
    session_id = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
    first = store.save(
        session_id,
        "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
        b"\x10\0" * 16_000,
    )
    second = store.save(
        session_id,
        "cccccccc-cccc-cccc-cccc-cccccccccccc",
        b"\x20\0" * 16_000,
    )

    completed = store.build_complete_wav(
        session_id,
        [
            RecordingClip(first.relative_path, offset_ms=0),
            RecordingClip(second.relative_path, offset_ms=500),
        ],
    )

    with wave.open(str(completed), "rb") as wav:
        assert wav.getnchannels() == 1
        assert wav.getframerate() == 16_000
        assert wav.getnframes() == 24_000
        wav.setpos(8_000)
        overlap_sample = wav.readframes(1)
    assert int.from_bytes(overlap_sample, "little", signed=True) == 48


def test_recording_store_builds_and_invalidates_speaker_track(tmp_path):
    store = RecordingStore(tmp_path / "recordings", ffmpeg="missing-ffmpeg-for-test")
    session_id = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
    speaker_id = "dddddddd-dddd-dddd-dddd-dddddddddddd"
    first = store.save(
        session_id,
        "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
        b"\x10\0" * 16_000,
    )
    track_name = f"track-{speaker_id}.wav"
    track = store.build_complete_wav(
        session_id,
        [RecordingClip(first.relative_path, offset_ms=0)],
        track_name,
    )

    assert track == store.complete_path(session_id, track_name)
    assert track.is_file()

    store.save(
        session_id,
        "cccccccc-cccc-cccc-cccc-cccccccccccc",
        b"\x20\0" * 16_000,
    )
    assert not track.exists()


def test_recording_store_rejects_unsafe_artifact_name(tmp_path):
    store = RecordingStore(tmp_path / "recordings")
    with pytest.raises(ValueError):
        store.complete_path(
            "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
            "../all.wav",
        )
