"""Long-lived JSONL worker for the RSTT Qwen3-ASR backend.

The worker intentionally uses the existing ChatCaption Qwen environment and
loads exactly one Transformers model for its lifetime.  RSTT communicates with
it over stdin/stdout; diagnostics and model-loading progress stay on stderr.
"""

from __future__ import annotations

import argparse
import base64
import json
import sys
import time
from typing import Any


PROTOCOL_VERSION = 1
SAMPLE_RATE = 16_000


def configure_stdio() -> None:
    """Keep JSONL UTF-8 even when Windows inherits a legacy console code page."""

    for stream in (sys.stdin, sys.stdout, sys.stderr):
        reconfigure = getattr(stream, "reconfigure", None)
        if callable(reconfigure):
            reconfigure(encoding="utf-8", errors="replace")


def emit(message: dict[str, Any]) -> None:
    sys.stdout.write(json.dumps(message, ensure_ascii=False, separators=(",", ":")) + "\n")
    sys.stdout.flush()


def emit_error(request_id: str | None, message: str) -> None:
    emit(
        {
            "protocol_version": PROTOCOL_VERSION,
            "type": "error",
            "request_id": request_id,
            "message": message,
        }
    )


def resolve_device(torch: Any, requested: str) -> str:
    if requested == "cuda":
        if not torch.cuda.is_available():
            raise RuntimeError("CUDA was requested but is not available")
        return "cuda"
    if requested == "cpu":
        return "cpu"
    return "cuda" if torch.cuda.is_available() else "cpu"


def resolve_dtype(torch: Any, device: str, requested: str) -> Any:
    if requested == "float16":
        return torch.float16
    if requested == "bfloat16":
        return torch.bfloat16
    if requested == "float32":
        return torch.float32
    return torch.float16 if device == "cuda" else torch.float32


def synchronize(torch: Any) -> None:
    if torch.cuda.is_available():
        torch.cuda.synchronize()


def decode_audio(payload: dict[str, Any], np: Any) -> tuple[str, Any, str | None, str]:
    request_id = payload.get("request_id")
    if not isinstance(request_id, str) or not request_id.strip():
        raise ValueError("request_id must be a non-empty string")
    if payload.get("protocol_version") != PROTOCOL_VERSION:
        raise ValueError("unsupported protocol version")
    if payload.get("type") != "transcribe":
        raise ValueError("request type must be transcribe")
    if payload.get("audio_encoding") != "pcm_s16le_base64":
        raise ValueError("audio_encoding must be pcm_s16le_base64")
    encoded = payload.get("audio")
    if not isinstance(encoded, str):
        raise ValueError("audio must be a base64 string")
    try:
        raw_pcm = base64.b64decode(encoded, validate=True)
    except (ValueError, TypeError) as exc:
        raise ValueError("audio is not valid base64") from exc
    if len(raw_pcm) % 2:
        raise ValueError("16-bit PCM must contain an even number of bytes")
    try:
        sample_rate = int(payload.get("sample_rate"))
    except (TypeError, ValueError) as exc:
        raise ValueError("sample_rate must be an integer") from exc
    if sample_rate != SAMPLE_RATE:
        raise ValueError(f"Qwen sidecar requires {SAMPLE_RATE} Hz audio")
    language = payload.get("language")
    if language is not None and not isinstance(language, str):
        raise ValueError("language must be a string or null")
    context = payload.get("context", "")
    if not isinstance(context, str):
        raise ValueError("context must be a string")
    waveform = np.frombuffer(raw_pcm, dtype=np.int16).astype(np.float32) / 32768.0
    return request_id, waveform, language, context


def transcribe(
    model: Any,
    waveform: Any,
    language: str | None,
    context: str,
    torch: Any,
) -> tuple[str, str | None, float]:
    synchronize(torch)
    started = time.perf_counter()
    results = model.transcribe(
        audio=(waveform, SAMPLE_RATE),
        context=context,
        language=language,
    )
    synchronize(torch)
    latency_ms = (time.perf_counter() - started) * 1000.0
    if not results:
        return "", None, latency_ms
    result = results[0]
    text = str(getattr(result, "text", "") or "").strip()
    detected_language = getattr(result, "language", None)
    if detected_language is not None:
        detected_language = str(detected_language).strip() or None
    return text, detected_language, latency_ms


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="RSTT Qwen3-ASR JSONL sidecar")
    parser.add_argument("--personal-graph", action="store_true")
    parser.add_argument("--model-id", default="Qwen/Qwen3-ASR-1.7B")
    parser.add_argument("--device", choices=("auto", "cpu", "cuda"), default="auto")
    parser.add_argument(
        "--dtype",
        choices=("auto", "float16", "bfloat16", "float32"),
        default="auto",
    )
    parser.add_argument("--max-new-tokens", type=int, default=256)
    return parser


def main(argv: list[str] | None = None) -> int:
    configure_stdio()
    args = build_parser().parse_args(argv)
    try:
        import numpy as np
        import torch
        from qwen_asr import Qwen3ASRModel

        device = resolve_device(torch, args.device)
        dtype = resolve_dtype(torch, device, args.dtype)
        print(
            f"Loading {args.model_id} on {device} ({args.dtype})...",
            file=sys.stderr,
            flush=True,
        )
        started = time.perf_counter()
        model = Qwen3ASRModel.from_pretrained(
            args.model_id,
            dtype=dtype,
            device_map="cuda:0" if device == "cuda" else "cpu",
            max_inference_batch_size=1,
            max_new_tokens=max(1, int(args.max_new_tokens)),
        )
        if args.personal_graph:
            from personal_graph import GraphDecoder
            model.model.generate = GraphDecoder(model.model)
        load_ms = (time.perf_counter() - started) * 1000.0
    except Exception as exc:
        emit_error(None, f"worker startup failed: {exc}")
        return 1

    emit(
        {
            "protocol_version": PROTOCOL_VERSION,
            "type": "ready",
            "model_id": args.model_id,
            "device": device,
            "dtype": args.dtype,
            "load_ms": load_ms,
        }
    )

    for line in sys.stdin:
        if not line.strip():
            continue
        request_id: str | None = None
        try:
            payload = json.loads(line)
            if not isinstance(payload, dict):
                raise ValueError("request must be a JSON object")
            request_id_value = payload.get("request_id")
            request_id = request_id_value if isinstance(request_id_value, str) else None
            if payload.get("type") == "shutdown":
                emit(
                    {
                        "protocol_version": PROTOCOL_VERSION,
                        "type": "stopped",
                    }
                )
                return 0
            request_id, waveform, language, context = decode_audio(payload, np)
            text, detected_language, latency_ms = transcribe(
                model,
                waveform,
                language,
                context,
                torch,
            )
            emit(
                {
                    "protocol_version": PROTOCOL_VERSION,
                    "type": "result",
                    "request_id": request_id,
                    "text": text,
                    "language": detected_language,
                    "latency_ms": latency_ms,
                }
            )
        except json.JSONDecodeError as exc:
            emit_error(None, f"malformed request JSON: {exc}")
        except Exception as exc:
            emit_error(request_id, str(exc))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
