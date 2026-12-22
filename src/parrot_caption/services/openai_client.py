import json
import time

import httpx
from pydantic import BaseModel, Field

from ..config import Settings
from .api_usage import ApiUsageRecord, ApiUsageTracker


class OpenAIError(RuntimeError):
    """A user-facing API failure without provider response bodies or credentials."""


class DetectedAudioLanguage(BaseModel):
    code: str


class AudioTranscript(BaseModel):
    text: str
    languages: list[DetectedAudioLanguage] = Field(default_factory=list)


class OpenAIClient:
    def __init__(
        self,
        settings: Settings,
        http_client: httpx.AsyncClient | None = None,
        usage_tracker: ApiUsageTracker | None = None,
    ) -> None:
        self.settings = settings
        self.http_client = http_client
        self.usage_tracker = usage_tracker

    async def transcribe_audio(
        self,
        audio: bytes,
        *,
        filename: str = "speech.wav",
        prompt: str = "香港粵語、普通話及英文對話。忠實轉錄，中文使用繁體字，保留英文，毋須翻譯。",
        operation: str = "transcription",
        session_id: str | None = None,
    ) -> AudioTranscript:
        if not self.settings.openai_api_key:
            raise OpenAIError("Configure your OpenAI API key in Dashboard first")
        languages = [
            {"zh": "cmn"}.get(language.strip(), language.strip())
            for language in self.settings.allowed_source_languages.split(",")
            if language.strip()
        ]
        data = {
            "model": self.settings.openai_transcription_model,
            "response_format": "json",
            "prompt": prompt,
            "languages[]": languages,
        }
        response = None
        usage = {}
        output = None
        error_type = None
        started = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=45) as default_client:
                client = self.http_client or default_client
                response = await client.post(
                    "https://api.openai.com/v1/audio/transcriptions",
                    headers={"Authorization": f"Bearer {self.settings.openai_api_key.get_secret_value()}"},
                    data=data,
                    files={"file": (filename, audio, "audio/wav")},
                )
            response.raise_for_status()
            result = response.json()
            usage = result.get("usage") or {}
            output = AudioTranscript.model_validate(result)
            return output
        except httpx.HTTPStatusError as exc:
            error_type = type(exc).__name__
            message = {
                401: "OpenAI rejected this API key. Check the key in Dashboard.",
                403: "This OpenAI project does not have access to the transcription model.",
                404: "OpenAI transcription model is unavailable for this project.",
                429: "OpenAI quota or rate limit reached. Check billing or try again later.",
            }.get(exc.response.status_code, "OpenAI audio transcription failed. Try again later.")
            raise OpenAIError(message) from None
        except httpx.HTTPError as exc:
            error_type = type(exc).__name__
            raise OpenAIError("Could not reach OpenAI for audio transcription. Try again.") from None
        except (ValueError, TypeError) as exc:
            error_type = type(exc).__name__
            raise OpenAIError("OpenAI returned an invalid audio transcript. Try again.") from None
        finally:
            if self.usage_tracker:
                self.usage_tracker.record(ApiUsageRecord(
                    provider="openai", operation=operation,
                    model_name=self.settings.openai_transcription_model,
                    session_id=session_id,
                    status="error" if error_type else "success",
                    http_status=response.status_code if response is not None else None,
                    request_characters=len(prompt), request_bytes=len(audio),
                    response_characters=len(output.text) if output else 0,
                    response_bytes=len(response.content) if response is not None else 0,
                    prompt_tokens=usage.get("input_tokens"),
                    completion_tokens=usage.get("output_tokens"),
                    total_tokens=usage.get("total_tokens"),
                    latency_ms=(time.perf_counter() - started) * 1000,
                    error_type=error_type,
                ))

    async def generate(
        self,
        instructions: str,
        text: str,
        *,
        operation: str,
        model: str | None = None,
        reasoning_effort: str | None = None,
        max_output_tokens: int = 2048,
        text_format: dict | None = None,
        usage_context: dict | None = None,
    ) -> str:
        if not self.settings.openai_api_key:
            raise OpenAIError("Configure your OpenAI API key in Dashboard first")
        model_name = model or self.settings.openai_model
        payload = {
            "model": model_name,
            "instructions": instructions,
            "input": text,
            "max_output_tokens": max_output_tokens,
            "store": False,
        }
        if text_format:
            payload["text"] = {"format": text_format}
        if reasoning_effort is not None:
            payload["reasoning"] = {"effort": reasoning_effort}
        headers = {
            "Authorization": f"Bearer {self.settings.openai_api_key.get_secret_value()}",
        }
        started = time.perf_counter()
        response = None
        usage = {}
        output = ""
        error_type = None
        try:
            if self.http_client:
                response = await self.http_client.post(
                    "https://api.openai.com/v1/responses", headers=headers, json=payload,
                )
            else:
                async with httpx.AsyncClient(timeout=90) as client:
                    response = await client.post(
                        "https://api.openai.com/v1/responses", headers=headers, json=payload,
                    )
            response.raise_for_status()
            result = response.json()
            usage = result.get("usage") or {}
            if result.get("status") != "completed":
                raise ValueError("Incomplete response")
            output = "\n".join(
                part["text"]
                for item in result.get("output", [])
                if item.get("type") == "message"
                for part in item.get("content", [])
                if part.get("type") == "output_text"
            ).strip()
            if not output:
                raise ValueError("Empty response or refusal")
            return output
        except httpx.HTTPStatusError as exc:
            error_type = type(exc).__name__
            message = {
                401: "OpenAI rejected this API key. Check the key in Dashboard.",
                403: "This OpenAI project does not have access to the selected model.",
                404: "OpenAI model not found. Check the model ID in Dashboard.",
                429: "OpenAI quota or rate limit reached. Check billing or try again later.",
            }.get(exc.response.status_code, "OpenAI request failed. Try again later.")
            raise OpenAIError(message) from None
        except httpx.HTTPError as exc:
            error_type = type(exc).__name__
            raise OpenAIError("Could not reach OpenAI. Check your connection and try again.") from None
        except (ValueError, KeyError, TypeError) as exc:
            error_type = type(exc).__name__
            raise OpenAIError(
                "OpenAI did not return a complete text response. Try again or use another model."
            ) from None
        finally:
            if self.usage_tracker:
                context = usage_context or {}
                self.usage_tracker.record(ApiUsageRecord(
                    provider="openai",
                    operation=operation,
                    model_name=model_name,
                    session_id=context.get("session_id"),
                    segment_id=context.get("segment_id"),
                    translation_id=context.get("translation_id"),
                    source_language=context.get("source_language"),
                    target_language=context.get("target_language"),
                    status="error" if error_type else "success",
                    http_status=response.status_code if response is not None else None,
                    source_characters=len(text),
                    request_characters=len(instructions) + len(text),
                    response_characters=len(output),
                    request_bytes=len(json.dumps(payload, ensure_ascii=False).encode("utf-8")),
                    response_bytes=len(response.content) if response is not None else 0,
                    prompt_tokens=usage.get("input_tokens"),
                    completion_tokens=usage.get("output_tokens"),
                    total_tokens=usage.get("total_tokens"),
                    latency_ms=(time.perf_counter() - started) * 1000,
                    error_type=error_type,
                ))
