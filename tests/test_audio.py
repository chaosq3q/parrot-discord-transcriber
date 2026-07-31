import struct
from datetime import timedelta

from parrot_caption.services.audio import PerUserSegmenter


def stereo_frame(value: int, samples: int = 960) -> bytes:
    return b"".join(struct.pack("<hh", value, value) for _ in range(samples))


def test_per_user_audio_never_mixes_speakers():
    segments = []
    segmenter = PerUserSegmenter(
        segments.append,
        min_segment_ms=20,
        end_silence_ms=20,
        max_segment_ms=100,
        provisional_interval_ms=1000,
        rms_threshold=100,
    )
    segmenter.feed("alpha", stereo_frame(2000))
    segmenter.feed("beta", stereo_frame(4000))
    segmenter.feed("alpha", stereo_frame(0))
    segmenter.feed("beta", stereo_frame(0))
    segmenter.flush()
    assert {segment.discord_user_id for segment in segments} == {"alpha", "beta"}
    assert all(segment.pcm_16khz_mono for segment in segments)


def test_silence_before_message_end_does_not_request_translation():
    segments = []
    segmenter = PerUserSegmenter(
        segments.append,
        min_segment_ms=10,
        translation_silence_ms=2,
        end_silence_ms=15,
        max_segment_ms=10_000,
        provisional_interval_ms=10_000,
        rms_threshold=100,
    )
    segmenter.feed("alpha", stereo_frame(2000))
    last_voice = segmenter.buffers["alpha"].last_voice_at
    segmenter.tick(last_voice + timedelta(milliseconds=4))

    assert segments == []
    assert "alpha" in segmenter.buffers

    segmenter.tick(last_voice + timedelta(milliseconds=16))

    assert segments[-1].provisional is False
    assert "alpha" not in segmenter.buffers


def test_wall_clock_maximum_forces_a_new_message():
    segments = []
    segmenter = PerUserSegmenter(
        segments.append,
        min_segment_ms=20,
        translation_silence_ms=10_000,
        end_silence_ms=20_000,
        max_segment_ms=1_000,
        provisional_interval_ms=10_000,
        rms_threshold=100,
    )
    segmenter.feed("alpha", stereo_frame(2000))
    started = segmenter.buffers["alpha"].started_at

    segmenter.tick(started + timedelta(milliseconds=1_001))

    assert len(segments) == 1
    assert segments[0].provisional is False
    assert "alpha" not in segmenter.buffers


def test_silence_does_not_create_an_active_speaker_buffer():
    segmenter = PerUserSegmenter(
        lambda _segment: None,
        rms_threshold=100,
    )

    segmenter.feed("silent-user", stereo_frame(0))

    assert "silent-user" not in segmenter.buffers


def test_sub_second_voice_is_discarded_without_segment():
    segments = []
    segmenter = PerUserSegmenter(
        segments.append,
        min_segment_ms=1_000,
        translation_silence_ms=100,
        end_silence_ms=200,
        max_segment_ms=10_000,
        provisional_interval_ms=250,
        rms_threshold=100,
    )
    for _ in range(20):
        segmenter.feed("short-tap", stereo_frame(2000))
    state = segmenter.buffers["short-tap"]

    segmenter.tick(state.last_voice_at + timedelta(milliseconds=250))

    assert segments == []
    assert "short-tap" not in segmenter.buffers
