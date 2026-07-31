from datetime import datetime, timedelta, timezone

from parrot_caption.main import _elapsed_timestamp, _srt_timestamp


def test_elapsed_timestamp_uses_recording_relative_clock():
    origin = datetime(2026, 7, 26, 10, 0, tzinfo=timezone.utc)
    value = origin + timedelta(hours=1, minutes=2, seconds=3, milliseconds=456)

    assert _elapsed_timestamp(value, origin) == "01:02:03.456"
    assert _srt_timestamp(value, origin) == "01:02:03,456"


def test_elapsed_timestamp_never_goes_negative():
    origin = datetime(2026, 7, 26, 10, 0, tzinfo=timezone.utc)
    assert _elapsed_timestamp(origin - timedelta(seconds=5), origin) == "00:00:00.000"
