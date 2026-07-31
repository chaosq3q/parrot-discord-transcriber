from datetime import datetime, timedelta, timezone

from parrot_caption.models import ApiUsageEvent
from parrot_caption.services.api_usage import ApiUsageRecord, ApiUsageTracker, usage_summary


def test_api_usage_ledger_keeps_metadata_without_request_text(db):
    tracker = ApiUsageTracker(lambda: db)
    now = datetime.now(timezone.utc)
    tracker._write_batch(
        [
            ApiUsageRecord(
                provider="google",
                operation="translation",
                model_name="translate-v2",
                session_id="session-1",
                segment_id="segment-1",
                translation_id="translation-1",
                source_language="yue",
                target_language="en",
                status="success",
                http_status=200,
                source_characters=12,
                request_characters=12,
                response_characters=24,
                request_bytes=42,
                response_bytes=80,
                latency_ms=123.4,
                created_at=now,
            ),
            ApiUsageRecord(
                provider="google",
                status="error",
                http_status=429,
                source_characters=10,
                request_characters=10,
                response_characters=0,
                latency_ms=450,
                error_type="HTTPStatusError",
                created_at=now + timedelta(seconds=1),
            ),
        ]
    )

    rows = db.query(ApiUsageEvent).all()
    assert len(rows) == 2
    assert rows[0].source_characters == 12
    assert rows[0].response_characters == 24
    assert not hasattr(rows[0], "request_text")
    assert not hasattr(rows[0], "response_text")

    summary = usage_summary(db)
    assert summary["requests"] == 2
    assert summary["successful_requests"] == 1
    assert summary["failed_requests"] == 1
    assert summary["source_characters"] == 22
    assert summary["response_characters"] == 24
    assert summary["providers"][0]["provider"] == "google"


def test_usage_summary_can_scope_to_session(db):
    tracker = ApiUsageTracker(lambda: db)
    tracker._write_batch(
        [
            ApiUsageRecord(provider="azure", session_id="wanted", status="success"),
            ApiUsageRecord(provider="azure", session_id="other", status="success"),
        ]
    )

    summary = usage_summary(db, session_id="wanted")
    assert summary["requests"] == 1
