"""One persistent transcription socket per Discord speaker, with incremental captions."""

import asyncio
import audioop
import base64
import json
import time
from dataclasses import dataclass, field, replace

from websockets.asyncio.client import connect
from websockets.exceptions import InvalidStatus

from ..config import Settings
from .api_usage import ApiUsageRecord, ApiUsageTracker
from .openai_client import OpenAIError
from .transcription import TranscriptionJob, TranscriptionResult


@dataclass
class RealtimeTurn:
    job: TranscriptionJob
    item_id: str | None = None
    text: str = ""
    sent_bytes: int = 0
    last_preview: float = 0
    started: float = field(default_factory=time.perf_counter)
    committed: float | None = None
    done: asyncio.Event = field(default_factory=asyncio.Event)


class RealtimeSpeakerStream:
    def __init__(self, settings: Settings, on_result, on_error, usage_tracker: ApiUsageTracker):
        self.settings = settings
        self.on_result = on_result
        self.on_error = on_error
        self.usage_tracker = usage_tracker
        self.queue: asyncio.Queue[TranscriptionJob | None] = asyncio.Queue()
        self.turns: list[RealtimeTurn] = []
        self.connected = False
        self.error: str | None = None
        self.task = asyncio.create_task(self.run(), name="openai-realtime-speaker")

    def put(self, job: TranscriptionJob) -> None:
        if not self.error:
            self.queue.put_nowait(job)

    async def finish(self) -> None:
        self.queue.put_nowait(None)
        await self.task

    async def close(self) -> None:
        self.task.cancel()
        await asyncio.gather(self.task, return_exceptions=True)

    def transcription_options(self, job: TranscriptionJob | None = None) -> dict:
        language = (job.language_hint if job else None) or self.settings.default_source_language
        language_name = {"yue": "香港粵語", "zh": "普通話", "en": "English"}.get(language, language)
        prompt = (
            f"呢位說話者主要使用{language_name}，可能夾雜英文或普通話。"
            "忠實保留原本語言及廣東話口語，中文使用繁體字，保留英文。毋須翻譯。"
        )
        if job and job.previous_text:
            prompt += f"\n同一位說話者上一段內容，只供語境參考，唔好重複：{job.previous_text[-300:]}"
        return {
            "model": self.settings.openai_transcription_model,
            "delay": self.settings.openai_realtime_delay,
            "languages": [
                {"zh": "cmn"}.get(code.strip(), code.strip())
                for code in self.settings.allowed_source_languages.split(",") if code.strip()
            ],
            "prompt": prompt,
        }

    async def run(self) -> None:
        workers = []
        try:
            async with connect(
                "wss://api.openai.com/v1/realtime?intent=transcription",
                additional_headers={
                    "Authorization": f"Bearer {self.settings.openai_api_key.get_secret_value()}",
                },
                open_timeout=15,
            ) as socket:
                await socket.send(json.dumps({
                    "type": "session.update",
                    "session": {"type": "transcription", "audio": {"input": {
                        "format": {"type": "audio/pcm", "rate": 24000},
                        "transcription": self.transcription_options(),
                        "turn_detection": None,
                    }}},
                }))
                async with asyncio.timeout(15):
                    async for raw in socket:
                        event = json.loads(raw)
                        if event["type"] == "error":
                            raise OpenAIError("OpenAI rejected the realtime session configuration. Check model access.")
                        if event["type"] == "session.updated":
                            break
                    else:
                        raise OpenAIError("OpenAI closed the realtime connection before it was ready.")
                self.connected = True
                workers = [
                    asyncio.create_task(self.send_audio(socket)),
                    asyncio.create_task(self.receive_text(socket)),
                ]
                done, _pending = await asyncio.wait(workers, return_when=asyncio.FIRST_COMPLETED)
                for worker in done:
                    worker.result()
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            status = exc.response.status_code if isinstance(exc, InvalidStatus) else None
            self.error = (
                f"OpenAI realtime connection rejected (HTTP {status}). Check API key, quota, and model access."
                if status else str(exc) if isinstance(exc, OpenAIError)
                else "OpenAI realtime connection failed. Stop and restart captions to reconnect."
            )
            pending = [turn for turn in self.turns if not turn.done.is_set()]
            if not pending and not self.queue.empty():
                job = self.queue.get_nowait()
                if job:
                    pending = [RealtimeTurn(job)]
            for turn in pending:
                self.record_usage(turn, "error")
                await self.on_error(turn.job, OpenAIError(self.error))
                turn.done.set()
        finally:
            self.connected = False
            for worker in workers:
                worker.cancel()
            await asyncio.gather(*workers, return_exceptions=True)

    async def send_audio(self, socket) -> None:
        turn = None
        rate_state = None
        while True:
            job = await self.queue.get()
            if job is None:
                async with asyncio.timeout(15):
                    await asyncio.gather(*(item.done.wait() for item in self.turns))
                return
            if turn is None or turn.job.audio.started_at != job.audio.started_at:
                turn = RealtimeTurn(job)
                self.turns.append(turn)
                rate_state = None
                await socket.send(json.dumps({
                    "type": "session.update",
                    "session": {"type": "transcription", "audio": {"input": {
                        "transcription": self.transcription_options(job),
                    }}},
                }))
            turn.job = job
            # Final jobs carry the complete PCM for recording. Only send the tail
            # not already streamed by on_frame, then commit this turn exactly once.
            pcm = (
                job.audio.pcm_16khz_mono[turn.sent_bytes:]
                if not job.audio.provisional else job.audio.pcm_16khz_mono
            )
            if pcm:
                converted, rate_state = audioop.ratecv(pcm, 2, 1, 16000, 24000, rate_state)
                turn.sent_bytes += len(pcm)
                await socket.send(json.dumps({
                    "type": "input_audio_buffer.append",
                    "audio": base64.b64encode(converted).decode("ascii"),
                }))
            if not job.audio.provisional:
                turn.committed = time.perf_counter()
                await socket.send(json.dumps({"type": "input_audio_buffer.commit"}))

    async def receive_text(self, socket) -> None:
        async for raw in socket:
            event = json.loads(raw)
            kind = event["type"]
            if kind == "error":
                raise OpenAIError("OpenAI reported a realtime transcription error. Check model access and quota.")
            if kind not in {
                "input_audio_buffer.committed",
                "conversation.item.input_audio_transcription.delta",
                "conversation.item.input_audio_transcription.completed",
                "conversation.item.input_audio_transcription.failed",
            }:
                continue
            item_id = event["item_id"]
            turn = next((item for item in self.turns if item.item_id == item_id), None)
            if turn is None:
                turn = next((item for item in self.turns if item.item_id is None), None)
                if turn is None:
                    raise OpenAIError("OpenAI returned a transcript without a matching audio turn.")
                turn.item_id = item_id
            if kind.endswith(".failed"):
                raise OpenAIError("OpenAI could not transcribe an audio turn. Stop and restart captions to retry.")
            if kind.endswith(".delta"):
                turn.text += event.get("delta", "")
                now = time.perf_counter()
                if now - turn.last_preview < 0.1:
                    continue
                turn.last_preview = now
                preview = replace(turn.job, audio=replace(turn.job.audio, provisional=True))
                await self.on_result(TranscriptionResult(
                    preview, turn.text, None, None, (now - turn.started) * 1000,
                ))
            elif kind.endswith(".completed"):
                turn.text = event["transcript"]
                await self.on_result(TranscriptionResult(
                    turn.job, turn.text, None, None,
                    (time.perf_counter() - (turn.committed or turn.started)) * 1000,
                ))
                self.record_usage(turn, "success", event.get("usage"))
                turn.done.set()
                self.turns.remove(turn)
        raise OpenAIError("OpenAI closed the realtime connection. Stop and restart captions to reconnect.")

    def record_usage(self, turn: RealtimeTurn, status: str, usage: dict | None = None) -> None:
        usage = usage or {}
        self.usage_tracker.record(ApiUsageRecord(
            provider="openai", operation="realtime_transcription",
            model_name=self.settings.openai_transcription_model,
            session_id=turn.job.session_id, status=status,
            request_bytes=turn.sent_bytes * 3 // 2,
            response_characters=len(turn.text),
            prompt_tokens=usage.get("input_tokens"),
            completion_tokens=usage.get("output_tokens"), total_tokens=usage.get("total_tokens"),
            latency_ms=(time.perf_counter() - (turn.committed or turn.started)) * 1000,
            error_type="RealtimeError" if status == "error" else None,
        ))
