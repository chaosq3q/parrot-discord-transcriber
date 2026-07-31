import asyncio
from datetime import datetime, timedelta, timezone

import httpx
import pytest
from pydantic import SecretStr
from sqlalchemy import func, select
from sqlalchemy.orm import sessionmaker

from parrot_caption.config import Settings
from parrot_caption.models import (
    JobStatus,
    SegmentStatus,
    SessionRecord,
    SessionStatus,
    Translation,
    TranslationJob,
)
from parrot_caption.schemas import SegmentCreate, SegmentUpdate
from parrot_caption.services.segments import create_segment, load_segment, revise_segment
from parrot_caption.services.translation import (
    AzureTranslatorClient,
    GoogleTranslateClient,
    cancel_unfocused_translation_jobs,
    enqueue_translation,
    has_prompt_leak,
    is_target_language,
    run_translation_once,
    source_matches_target,
    translation_identity,
)


def test_translation_cache_key_reuses_same_revision_language_and_model(db):
    record = SessionRecord(
        guild_id="g",
        guild_name="G",
        voice_channel_id="c",
        voice_channel_name="C",
        status=SessionStatus.active,
    )
    db.add(record)
    db.commit()
    now = datetime.now(timezone.utc)
    segment = create_segment(
        db,
        SegmentCreate(
            session_id=record.id,
            discord_user_id="u",
            display_name="U",
            sequence_number=1,
            raw_text="你好",
            audio_started_at=now,
            audio_ended_at=now + timedelta(seconds=1),
            status=SegmentStatus.final,
        ),
    )
    settings = Settings(lm_studio_model="qwen3.5-2b")
    first, first_cached = enqueue_translation(db, segment, "en", settings)
    second, second_cached = enqueue_translation(db, segment, "en", settings)
    third, third_cached = enqueue_translation(db, segment, "ja", settings)
    assert not first_cached
    assert second_cached
    assert first.id == second.id
    assert not third_cached
    assert third.id != first.id


def test_provisional_segment_cannot_enqueue_translation(db):
    settings = Settings()
    now = datetime.now(timezone.utc)
    session = SessionRecord(
        guild_id="guild-provisional",
        guild_name="Guild",
        voice_channel_id="channel-provisional",
        voice_channel_name="Voice",
        status=SessionStatus.active,
    )
    db.add(session)
    db.commit()
    segment = create_segment(
        db,
        SegmentCreate(
            session_id=session.id,
            discord_user_id="speaker-provisional",
            display_name="Speaker",
            sequence_number=1,
            raw_text="This text is still changing",
            audio_started_at=now,
            audio_ended_at=now + timedelta(seconds=2),
            status=SegmentStatus.provisional,
        ),
    )

    with pytest.raises(ValueError, match="only available.*final"):
        enqueue_translation(db, segment, "fr", settings)

    assert db.scalar(select(func.count(Translation.id))) == 0


def test_visible_window_cancels_and_later_requeues_offscreen_translation(db):
    record = SessionRecord(
        guild_id="g-window",
        guild_name="G",
        voice_channel_id="c",
        voice_channel_name="C",
        status=SessionStatus.active,
    )
    db.add(record)
    db.commit()
    now = datetime.now(timezone.utc)
    segments = [
        create_segment(
            db,
            SegmentCreate(
                session_id=record.id,
                discord_user_id=f"u-{index}",
                display_name=f"U {index}",
                sequence_number=index,
                raw_text=f"Source sentence {index}",
                audio_started_at=now + timedelta(seconds=index),
                audio_ended_at=now + timedelta(seconds=index + 1),
                status=SegmentStatus.final,
            ),
        )
        for index in (1, 2)
    ]
    settings = Settings(lm_studio_model="qwen3.5-2b")
    focused_translation, _ = enqueue_translation(db, segments[0], "fr", settings)
    offscreen_translation, _ = enqueue_translation(db, segments[1], "fr", settings)

    cancelled_ids = cancel_unfocused_translation_jobs(db, "fr", {segments[0].id})

    db.refresh(focused_translation)
    db.refresh(offscreen_translation)
    assert cancelled_ids == [offscreen_translation.id]
    assert focused_translation.status == JobStatus.pending
    assert offscreen_translation.status == JobStatus.cancelled

    requeued, cached = enqueue_translation(db, segments[1], "fr", settings)
    assert not cached
    assert requeued.id == offscreen_translation.id
    assert requeued.status == JobStatus.pending


def test_target_language_validation_rejects_wrong_scripts_and_vietnamese():
    assert is_target_language("This is a natural English translation.", "en")
    assert has_prompt_leak(
        "CRITICAL RETRY: The previous attempt used the wrong language."
    )
    assert not has_prompt_leak("This is a natural English translation.")
    assert not is_target_language("今天我們一起測試字幕翻譯。", "en")
    assert not is_target_language(
        "Hôm nay, trước khi đến đây, một số trẻ em đã đưa tay lên.",
        "en",
    )
    assert source_matches_target("en", "en")
    assert source_matches_target("zh", "zh-HK")
    assert source_matches_target("yue", "zh-HK")
    assert not source_matches_target("zh", "en")


def test_translation_cache_identity_changes_with_provider():
    assert translation_identity(Settings(translation_provider="azure")) == (
        "azure-translator",
        "v3",
    )
    assert translation_identity(Settings(translation_provider="google")) == (
        "google-translate",
        "v2",
    )


async def test_azure_translator_uses_cantonese_language_code():
    async def handler(request: httpx.Request):
        assert request.headers["ocp-apim-subscription-key"] == "azure-secret"
        assert request.url.params["from"] == "yue"
        assert request.url.params["to"] == "en"
        return httpx.Response(
            200,
            json=[{"translations": [{"text": "Hello", "to": "en"}]}],
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        result = await AzureTranslatorClient(
            Settings(azure_translator_key=SecretStr("azure-secret")),
            client,
        ).translate("你好", "en", source_language="yue")

    assert result["translated_text"] == "Hello"


async def test_google_translator_decodes_response_and_keeps_key_out_of_body():
    class CapturingTracker:
        def __init__(self):
            self.records = []

        def record(self, record):
            self.records.append(record)

    tracker = CapturingTracker()

    async def handler(request: httpx.Request):
        assert request.url.params["key"] == "google-secret"
        assert b"google-secret" not in request.content
        return httpx.Response(
            200,
            json={
                "data": {
                    "translations": [
                        {
                            "translatedText": "Tom &amp; Jerry",
                            "detectedSourceLanguage": "en",
                        }
                    ]
                }
            },
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        result = await GoogleTranslateClient(
            Settings(google_translate_api_key=SecretStr("google-secret")),
            client,
            tracker,
        ).translate("Tom and Jerry", "zh-TW", source_language="en")

    assert result["translated_text"] == "Tom & Jerry"
    assert len(tracker.records) == 1
    usage = tracker.records[0]
    assert usage.provider == "google"
    assert usage.status == "success"
    assert usage.source_characters == len("Tom and Jerry")
    assert usage.response_characters == len("Tom & Jerry")


async def test_two_workers_claim_a_translation_only_once(db):
    record = SessionRecord(
        guild_id="g-claim",
        guild_name="G",
        voice_channel_id="c",
        voice_channel_name="C",
        status=SessionStatus.active,
    )
    db.add(record)
    db.commit()
    now = datetime.now(timezone.utc)
    segment = create_segment(
        db,
        SegmentCreate(
            session_id=record.id,
            discord_user_id="u-claim",
            display_name="U",
            sequence_number=1,
            raw_text="Only send this sentence once.",
            source_language="en",
            audio_started_at=now,
            audio_ended_at=now + timedelta(seconds=1),
            status=SegmentStatus.final,
        ),
    )
    settings = Settings(lm_studio_model="qwen3.5-2b")
    enqueue_translation(db, segment, "fr", settings)
    factory = sessionmaker(bind=db.bind, expire_on_commit=False)

    class CountingClient:
        calls = 0

        async def translate(self, *_args, **_kwargs):
            self.calls += 1
            await asyncio.sleep(0)
            return {
                "translated_text": "Envoyez cette phrase une seule fois.",
                "detected_source_language": "en",
                "uncertain_terms": [],
            }

    client = CountingClient()
    await asyncio.gather(
        run_translation_once(factory, settings, lm_client=client),
        run_translation_once(factory, settings, lm_client=client),
    )

    assert client.calls == 1


async def test_running_translation_cannot_overwrite_newer_revision(db):
    record = SessionRecord(
        guild_id="g-stale",
        guild_name="G",
        voice_channel_id="c",
        voice_channel_name="C",
        status=SessionStatus.active,
    )
    db.add(record)
    db.commit()
    now = datetime.now(timezone.utc)
    segment = create_segment(
        db,
        SegmentCreate(
            session_id=record.id,
            discord_user_id="u-stale",
            display_name="U",
            sequence_number=1,
            raw_text="original source words",
            audio_started_at=now,
            audio_ended_at=now + timedelta(seconds=1),
            status=SegmentStatus.final,
        ),
    )
    settings = Settings(lm_studio_model="qwen3.5-2b")
    translation, _ = enqueue_translation(db, segment, "fr", settings)
    factory = sessionmaker(bind=db.bind, expire_on_commit=False)

    class RevisingClient:
        async def translate(self, *_args, **_kwargs):
            with factory() as other:
                current = load_segment(other, segment.id)
                revise_segment(
                    other,
                    current,
                    SegmentUpdate(
                        raw_text="newer source words",
                        audio_ended_at=now + timedelta(seconds=2),
                        status=SegmentStatus.final,
                    ),
                )
            return {
                "translated_text": "mots traduits",
                "detected_source_language": "en",
                "uncertain_terms": [],
            }

    result = await run_translation_once(factory, settings, lm_client=RevisingClient())

    with factory() as check:
        job = check.scalar(
            select(TranslationJob).where(
                TranslationJob.translation_id == translation.id
            )
        )
    assert result.status == JobStatus.failed
    assert result.error == "invalidated_by_revision"
    assert job.status == JobStatus.failed


async def test_translation_retries_twice_then_completes(db):
    record = SessionRecord(
        guild_id="g-retry",
        guild_name="G",
        voice_channel_id="c",
        voice_channel_name="C",
        status=SessionStatus.active,
    )
    db.add(record)
    db.commit()
    now = datetime.now(timezone.utc)
    segment = create_segment(
        db,
        SegmentCreate(
            session_id=record.id,
            discord_user_id="u-retry",
            display_name="U",
            sequence_number=1,
            raw_text="Retry this source sentence.",
            source_language="en",
            audio_started_at=now,
            audio_ended_at=now + timedelta(seconds=1),
            status=SegmentStatus.final,
        ),
    )
    settings = Settings(lm_studio_model="qwen3.5-2b")
    translation, _ = enqueue_translation(db, segment, "fr", settings)
    factory = sessionmaker(bind=db.bind, expire_on_commit=False)

    class FlakyClient:
        attempts = 0

        async def translate(self, *_args, **_kwargs):
            self.attempts += 1
            if self.attempts < 3:
                raise TimeoutError("LM Studio temporarily unavailable")
            return {
                "translated_text": "Une phrase traduite.",
                "detected_source_language": "en",
                "uncertain_terms": [],
            }

    client = FlakyClient()
    first = await run_translation_once(factory, settings, lm_client=client)
    assert first.status == JobStatus.retry
    with factory() as retry_db:
        job = retry_db.scalar(
            select(TranslationJob).where(
                TranslationJob.translation_id == translation.id
            )
        )
        job.next_attempt_at = datetime.now(timezone.utc) - timedelta(seconds=1)
        retry_db.commit()

    second = await run_translation_once(factory, settings, lm_client=client)
    assert second.status == JobStatus.retry
    with factory() as retry_db:
        job = retry_db.scalar(
            select(TranslationJob).where(
                TranslationJob.translation_id == translation.id
            )
        )
        job.next_attempt_at = datetime.now(timezone.utc) - timedelta(seconds=1)
        retry_db.commit()

    third = await run_translation_once(factory, settings, lm_client=client)
    assert third.status == JobStatus.completed
    assert third.translated_text == "Une phrase traduite."
