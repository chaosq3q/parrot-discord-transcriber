from __future__ import annotations

import asyncio
import gc
import io
import math
import re
import time
import wave
from dataclasses import dataclass, field
from datetime import datetime
from typing import Awaitable, Callable

from ..config import Settings
from .audio import AudioSegment
from .api_usage import ApiUsageTracker
from .openai_client import OpenAIClient, OpenAIError
from .model_manager import (
    LOCAL_CANTONESE_MODEL_ID,
    installed_model_path,
)


def resolve_whisper_model_source(settings: Settings) -> str:
    """Resolve a stable UI model ID to a CTranslate2 model directory."""
    installed_path = installed_model_path(settings, settings.whisper_model)
    if installed_path:
        return str(installed_path)
    if settings.whisper_model != LOCAL_CANTONESE_MODEL_ID:
        return settings.whisper_model
    raise FileNotFoundError(
        "Cantonese Whisper model is incomplete or missing under: "
        f"{settings.whisper_cantonese_model_path.expanduser()}"
    )


def local_cantonese_model_available(settings: Settings) -> bool:
    candidate = settings.model_copy(update={"whisper_model": LOCAL_CANTONESE_MODEL_ID})
    try:
        resolve_whisper_model_source(candidate)
        return True
    except (OSError, ValueError):
        return False


def collapse_adjacent_duplicate_sentences(text: str) -> str:
    sentences = re.split(r"(?<=[.!?。！？])\s+", text.strip())
    collapsed: list[str] = []
    previous = ""
    for sentence in sentences:
        normalized = re.sub(r"\s+", "", sentence).casefold()
        if normalized and normalized == previous:
            continue
        collapsed.append(sentence)
        previous = normalized
    return " ".join(collapsed).strip()


@dataclass(order=True)
class TranscriptionJob:
    priority: int
    sequence: int
    audio: AudioSegment = field(compare=False)
    username: str | None = field(compare=False)
    display_name: str = field(compare=False)
    avatar_url: str | None = field(compare=False, default=None)
    language_hint: str | None = field(compare=False, default=None)
    previous_text: str | None = field(compare=False, default=None)
    attempts: int = field(compare=False, default=0)
    session_id: str | None = field(compare=False, default=None)


@dataclass
class TranscriptionResult:
    job: TranscriptionJob
    text: str
    language: str | None
    confidence: float | None
    latency_ms: float


class WhisperTranscriber:
    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._model = None
        self._traditional_converter = None

    def load(self) -> None:
        if self._model is not None:
            return
        from faster_whisper import WhisperModel

        self._model = WhisperModel(
            resolve_whisper_model_source(self.settings),
            device="cuda",
            compute_type=self.settings.whisper_compute_type,
        )

    def unload(self) -> None:
        self._model = None
        gc.collect()
        try:
            import torch

            if torch.cuda.is_available():
                torch.cuda.empty_cache()
        except ImportError:
            pass

    @staticmethod
    def _wav_bytes(pcm: bytes) -> bytes:
        buffer = io.BytesIO()
        with wave.open(buffer, "wb") as wav:
            wav.setnchannels(1)
            wav.setsampwidth(2)
            wav.setframerate(16_000)
            wav.writeframes(pcm)
        return buffer.getvalue()

    @staticmethod
    def _normalise_language(language: str | None) -> str | None:
        if not language:
            return None
        language = language.lower()
        if language in {"yue", "cantonese"}:
            return "yue"
        return "zh" if language.startswith("zh") or language in {"mandarin", "chinese"} else language

    @classmethod
    def _choose_language(
        cls,
        detected: str | None,
        all_probabilities: list[tuple[str, float]] | None,
        allowed: set[str],
        history_hint: str | None,
    ) -> str:
        detected = cls._normalise_language(detected)
        history_hint = cls._normalise_language(history_hint)
        probabilities: dict[str, float] = {}
        for language, probability in all_probabilities or []:
            normalized = cls._normalise_language(language)
            if normalized in allowed:
                probabilities[normalized] = max(
                    probabilities.get(normalized, 0.0),
                    float(probability),
                )
        if probabilities:
            scores = dict(probabilities)
            if history_hint in scores:
                # History is a preference, not a lock. A clearly stronger current
                # detection can still switch the speaker to another language.
                scores[history_hint] += 0.15
            return max(scores, key=lambda language: scores[language])
        if detected in allowed:
            return detected
        if history_hint in allowed:
            return history_hint
        return "yue" if "yue" in allowed else next(iter(sorted(allowed)), "yue")

    @staticmethod
    def _has_unexpected_script(text: str) -> bool:
        return bool(
            re.search(
                r"[\u3040-\u30ff\u0e00-\u0e7f\u0400-\u04ff]",
                text,
            )
        )

    def _initial_prompt(self, job: TranscriptionJob) -> str:
        prompt = (
            "以下係香港粵語或英文對話。粵語必須忠實寫成繁體中文及保留粵語用字；"
            "英文必須保留英文。不要翻譯，不要輸出日文、泰文或其他語言。"
        )
        if job.previous_text:
            prompt += f"\n上一段同一位說話者嘅內容，只供語境參考：{job.previous_text[-300:]}"
        if job.language_hint == "yue":
            prompt += "\n呢位說話者歷史上主要使用香港粵語。"
        elif job.language_hint == "zh":
            prompt += "\n呢位說話者歷史上主要使用普通話。"
        elif job.language_hint == "en":
            prompt += "\nThis speaker has historically used English most often."
        return prompt

    def _to_hong_kong_traditional(self, text: str) -> str:
        try:
            if self._traditional_converter is None:
                from opencc import OpenCC

                self._traditional_converter = OpenCC("s2hk")
            return self._traditional_converter.convert(text)
        except ImportError:
            return text

    def _run_model(self, job: TranscriptionJob, language: str | None = None):
        segments, info = self._model.transcribe(
            io.BytesIO(self._wav_bytes(job.audio.pcm_16khz_mono)),
            beam_size=1 if job.audio.provisional else 3,
            vad_filter=False,
            word_timestamps=False,
            condition_on_previous_text=False,
            initial_prompt=self._initial_prompt(job),
            language=language,
            language_detection_segments=2,
            language_detection_threshold=0.75,
        )
        parts = list(segments)
        return parts, info

    def transcribe(self, job: TranscriptionJob) -> TranscriptionResult:
        self.load()
        started = time.perf_counter()
        parts, info = self._run_model(job)
        text = collapse_adjacent_duplicate_sentences(
            "".join(segment.text for segment in parts).strip()
        )
        detected_language = self._normalise_language(getattr(info, "language", None))
        allowed = {
            self._normalise_language(item.strip())
            for item in self.settings.allowed_source_languages.split(",")
            if item.strip()
        }
        language = self._choose_language(
            detected_language,
            getattr(info, "all_language_probs", None),
            allowed,
            job.language_hint,
        )
        if (
            text
            and (
                detected_language not in allowed
                or language != detected_language
                or self._has_unexpected_script(text)
            )
        ):
            fallback = language or self._normalise_language(
                job.language_hint or self.settings.default_source_language
            )
            if fallback not in allowed:
                fallback = next(iter(allowed), "zh")
            parts, info = self._run_model(job, language=fallback)
            text = collapse_adjacent_duplicate_sentences(
                "".join(segment.text for segment in parts).strip()
            )
            language = self._normalise_language(getattr(info, "language", fallback)) or fallback
        if language in {"yue", "zh"}:
            text = self._to_hong_kong_traditional(text)
        log_probabilities = [
            segment.avg_logprob for segment in parts if segment.avg_logprob is not None
        ]
        confidence = (
            min(1.0, max(0.0, math.exp(sum(log_probabilities) / len(log_probabilities))))
            if log_probabilities
            else None
        )
        return TranscriptionResult(
            job=job,
            text=text,
            language=language,
            confidence=confidence,
            latency_ms=(time.perf_counter() - started) * 1000,
        )


class OpenAITranscriber:
    def __init__(self, settings: Settings, usage_tracker: ApiUsageTracker | None = None) -> None:
        self.settings = settings
        self.usage_tracker = usage_tracker

    def load(self) -> None:
        if not self.settings.openai_api_key:
            raise OpenAIError("Configure your OpenAI API key in Dashboard first")

    def unload(self) -> None:
        pass

    async def transcribe(self, job: TranscriptionJob) -> TranscriptionResult:
        started = time.perf_counter()
        prompt = "香港粵語、普通話及英文對話。忠實轉錄，中文使用繁體字，保留英文，毋須翻譯。"
        if job.previous_text:
            prompt += f"\n上一段內容只供語境參考，唔好重複：{job.previous_text[-300:]}"
        result = await OpenAIClient(self.settings, usage_tracker=self.usage_tracker).transcribe_audio(
            WhisperTranscriber._wav_bytes(job.audio.pcm_16khz_mono),
            prompt=prompt, session_id=job.session_id,
        )
        language = result.languages[0].code.lower() if result.languages else None
        language = {"cmn": "zh", "eng": "en"}.get(language, language)
        if language and language.startswith("zh"):
            language = "yue" if language == "zh-hk" else "zh"
        return TranscriptionResult(
            job, result.text.strip(), language, None,
            (time.perf_counter() - started) * 1000,
        )


def make_transcriber(settings: Settings, usage_tracker: ApiUsageTracker | None = None):
    if settings.transcription_provider == "openai":
        return OpenAITranscriber(settings, usage_tracker)
    if settings.transcription_provider == "personal-qwen":
        from .personal_qwen import PersonalQwen
        return PersonalQwen(settings)
    return WhisperTranscriber(settings)


class TranscriptionQueue:
    def __init__(
        self,
        settings: Settings,
        on_result: Callable[[TranscriptionResult], Awaitable[None]],
        maxsize: int = 100,
        on_error: Callable[[TranscriptionJob, Exception], Awaitable[None]] | None = None,
        usage_tracker: ApiUsageTracker | None = None,
    ) -> None:
        self.settings = settings
        self.on_result = on_result
        self.on_error = on_error
        self.queue: asyncio.PriorityQueue[TranscriptionJob] = asyncio.PriorityQueue(maxsize=maxsize)
        self.transcriber = make_transcriber(settings, usage_tracker)
        self._task: asyncio.Task | None = None
        self.current_job: TranscriptionJob | None = None
        self._latest_provisional: dict[tuple[str, datetime], datetime] = {}
        self._finalized_audio: set[tuple[str, datetime]] = set()

    @staticmethod
    def _audio_key(job: TranscriptionJob) -> tuple[str, datetime]:
        return job.audio.discord_user_id, job.audio.started_at

    async def put(self, job: TranscriptionJob) -> bool:
        key = self._audio_key(job)
        if self.queue.full() and job.audio.provisional:
            return False
        if job.audio.provisional:
            if key in self._finalized_audio:
                return False
            self._latest_provisional[key] = job.audio.ended_at
        else:
            self._finalized_audio.add(key)
            self._latest_provisional.pop(key, None)
            if len(self._finalized_audio) > 2_000:
                self._finalized_audio = {key}
        await self.queue.put(job)
        return True

    async def run(self) -> None:
        while True:
            job = await self.queue.get()
            try:
                if (
                    job.audio.provisional
                    and self._latest_provisional.get(self._audio_key(job))
                    != job.audio.ended_at
                ):
                    continue
                self.current_job = job
                try:
                    result = (
                        await self.transcriber.transcribe(job)
                        if isinstance(self.transcriber, OpenAITranscriber)
                        else await asyncio.to_thread(self.transcriber.transcribe, job)
                    )
                    await self.on_result(result)
                except Exception as exc:
                    if not job.audio.provisional and job.attempts < 1:
                        job.attempts += 1
                        await self.queue.put(job)
                    elif self.on_error:
                        await self.on_error(job, exc)
            finally:
                self.current_job = None
                self.queue.task_done()

    def start(self) -> None:
        if self._task is None:
            self._task = asyncio.create_task(self.run(), name="transcription-worker")

    async def stop(self) -> None:
        task = self._task
        self._task = None
        if task:
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
