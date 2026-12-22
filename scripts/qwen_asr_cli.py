"""Small local CLI for trying Qwen3-ASR with a microphone or a WAV file.

The official Qwen streaming API currently requires the vLLM backend.  The default
``live`` mode therefore uses short, rolling Transformers inferences so that the
prototype also works in a normal Python environment.  ``--backend vllm`` uses the
official streaming state API.
"""

from __future__ import annotations

import argparse
import json
import queue
import statistics
import sys
import time
from pathlib import Path
from typing import Any


MODEL_IDS = {
    "0.6B": "Qwen/Qwen3-ASR-0.6B",
    "1.7B": "Qwen/Qwen3-ASR-1.7B",
}
SAMPLE_RATE = 16_000


def require_runtime() -> tuple[Any, ...]:
    """Import optional runtime dependencies with an actionable error."""
    try:
        import numpy as np
        import sounddevice as sd
        import soundfile as sf
        import torch
        from qwen_asr import Qwen3ASRModel
    except ImportError as exc:
        raise SystemExit(
            "Missing Qwen ASR dependencies. Create a clean Python 3.11/3.12 environment and run:\n"
            "  python -m pip install -U qwen-asr sounddevice soundfile\n"
            f"Original import error: {exc}"
        ) from exc
    return np, sd, sf, torch, Qwen3ASRModel


def make_traditional_converter(enabled: bool) -> Any | None:
    if not enabled:
        return None
    try:
        from opencc import OpenCC
    except ImportError as exc:
        raise SystemExit(
            "Traditional Chinese output needs OpenCC. Install it with:\n"
            "  python -m pip install -U opencc-python-reimplemented"
        ) from exc
    # s2hk keeps Hong Kong Traditional Chinese and Cantonese vocabulary conventions.
    return OpenCC("s2hk")


def resolve_dtype(torch: Any, device: str, requested: str) -> Any:
    if requested == "float16":
        return torch.float16
    if requested == "bfloat16":
        return torch.bfloat16
    if requested == "float32":
        return torch.float32
    return torch.float16 if device == "cuda" else torch.float32


def resolve_device(torch: Any, requested: str) -> str:
    if requested == "cuda":
        if not torch.cuda.is_available():
            raise SystemExit("--device cuda was requested, but CUDA is not available.")
        return "cuda"
    if requested == "cpu":
        return "cpu"
    return "cuda" if torch.cuda.is_available() else "cpu"


def load_transformers_model(
    model_id: str,
    *,
    device: str,
    dtype_name: str,
    max_new_tokens: int,
) -> tuple[Any, Any]:
    _np, _sd, _sf, torch, Qwen3ASRModel = require_runtime()
    dtype = resolve_dtype(torch, device, dtype_name)
    device_map = "cuda:0" if device == "cuda" else "cpu"
    print(f"Loading {model_id} on {device} ({dtype_name})...", file=sys.stderr)
    started = time.perf_counter()
    model = Qwen3ASRModel.from_pretrained(
        model_id,
        dtype=dtype,
        device_map=device_map,
        max_inference_batch_size=1,
        max_new_tokens=max_new_tokens,
    )
    return model, (time.perf_counter() - started) * 1000


def load_vllm_model(model_id: str, *, gpu_memory_utilization: float) -> tuple[Any, Any]:
    _np, _sd, _sf, _torch, Qwen3ASRModel = require_runtime()
    print(f"Loading {model_id} with vLLM streaming...", file=sys.stderr)
    started = time.perf_counter()
    model = Qwen3ASRModel.LLM(
        model=model_id,
        gpu_memory_utilization=gpu_memory_utilization,
        max_new_tokens=32,
    )
    return model, (time.perf_counter() - started) * 1000


def resample_to_16k(wav: Any, sample_rate: int, np: Any) -> Any:
    wav = np.asarray(wav, dtype=np.float32)
    if wav.ndim == 2:
        wav = wav.mean(axis=1)
    if sample_rate == SAMPLE_RATE:
        return wav
    duration = wav.shape[0] / float(sample_rate)
    output_size = int(round(duration * SAMPLE_RATE))
    if output_size <= 0:
        return np.zeros((0,), dtype=np.float32)
    old_x = np.linspace(0.0, duration, num=wav.shape[0], endpoint=False)
    new_x = np.linspace(0.0, duration, num=output_size, endpoint=False)
    return np.interp(new_x, old_x, wav).astype(np.float32)


def read_audio(path: Path, np: Any, sf: Any) -> Any:
    with sf.SoundFile(str(path)) as audio:
        wav = audio.read(dtype="float32", always_2d=False)
        sample_rate = int(audio.samplerate)
    return resample_to_16k(wav, sample_rate, np)


def transcribe_once(
    model: Any,
    wav16k: Any,
    language: str | None,
    traditional_converter: Any | None = None,
) -> tuple[str, str | None]:
    results = model.transcribe(audio=(wav16k, SAMPLE_RATE), language=language)
    result = results[0]
    text = str(getattr(result, "text", "")).strip()
    if traditional_converter is not None:
        text = traditional_converter.convert(text)
    return text, getattr(result, "language", None)


def synchronize(torch: Any) -> None:
    if torch.cuda.is_available():
        torch.cuda.synchronize()


def benchmark_one(
    model_name: str,
    audio_path: Path,
    *,
    device: str,
    dtype: str,
    language: str | None,
    runs: int,
    traditional_converter: Any | None,
) -> dict[str, Any]:
    np, _sd, sf, _torch, _qwen = require_runtime()
    wav16k = read_audio(audio_path, np, sf)
    audio_seconds = len(wav16k) / SAMPLE_RATE
    model_id = MODEL_IDS[model_name]
    model, load_ms = load_transformers_model(
        model_id,
        device=device,
        dtype_name=dtype,
        max_new_tokens=256,
    )

    # One warmup removes most one-time kernel/cache cost from the comparison.
    transcribe_once(model, wav16k, language, traditional_converter)
    synchronize(_torch)
    latencies_ms: list[float] = []
    transcripts: list[str] = []
    languages: list[str | None] = []
    for _ in range(runs):
        synchronize(_torch)
        started = time.perf_counter()
        text, detected_language = transcribe_once(
            model,
            wav16k,
            language,
            traditional_converter,
        )
        synchronize(_torch)
        latencies_ms.append((time.perf_counter() - started) * 1000)
        transcripts.append(text)
        languages.append(detected_language)

    return {
        "model": model_id,
        "audio": str(audio_path),
        "audio_seconds": round(audio_seconds, 3),
        "load_ms": round(load_ms, 1),
        "runs": runs,
        "latency_ms": [round(value, 1) for value in latencies_ms],
        "average_latency_ms": round(statistics.mean(latencies_ms), 1),
        "real_time_factor": round(statistics.mean(latencies_ms) / 1000 / audio_seconds, 3)
        if audio_seconds
        else None,
        "detected_languages": languages,
        "transcript": transcripts[-1] if transcripts else "",
    }


def run_benchmark(args: argparse.Namespace) -> None:
    device = resolve_device(require_runtime()[3], args.device)
    reports = [
        benchmark_one(
            name,
            args.audio,
            device=device,
            dtype=args.dtype,
            language=args.language,
            runs=args.runs,
            traditional_converter=make_traditional_converter(args.traditional),
        )
        for name in args.models
    ]
    report = {
        "created_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "device": device,
        "dtype": args.dtype,
        "language_hint": args.language,
        "traditional_output": args.traditional,
        "results": reports,
    }
    output = args.output or Path("reports/qwen-asr-benchmark.json")
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(report, ensure_ascii=False, indent=2))
    print(f"\nReport written to {output.resolve()}")


def print_live(text: str, *, label: str = "LIVE") -> None:
    # ANSI clear-to-end avoids remnants when the next interim result is shorter.
    print(f"\r\033[K[{label}] {text}", end="", flush=True)


def run_chunk_live(args: argparse.Namespace, model: Any, np: Any) -> None:
    audio_queue: queue.Queue[Any] = queue.Queue(maxsize=100)
    chunk_samples = int(SAMPLE_RATE * args.chunk_ms / 1000)
    silence_samples = int(SAMPLE_RATE * args.silence_ms / 1000)
    rolling_samples = int(SAMPLE_RATE * args.rolling_ms / 1000)
    pending = np.zeros((0,), dtype=np.float32)
    utterance = np.zeros((0,), dtype=np.float32)
    silence_count = 0
    last_inference_size = 0
    had_speech = False
    stats: list[dict[str, float]] = []

    def callback(indata: Any, _frames: int, _time_info: Any, status: Any) -> None:
        if status:
            print(f"\n[audio] {status}", file=sys.stderr)
        try:
            audio_queue.put_nowait(indata[:, 0].copy())
        except queue.Full:
            print("\n[audio] inference is behind; dropping a microphone block", file=sys.stderr)

    def infer_current(final: bool) -> None:
        nonlocal last_inference_size
        if len(utterance) == 0:
            return
        started = time.perf_counter()
        text, detected_language = transcribe_once(
            model,
            utterance,
            args.language,
            args.traditional_converter,
        )
        latency_ms = (time.perf_counter() - started) * 1000
        stats.append({"latency_ms": latency_ms, "audio_seconds": len(utterance) / SAMPLE_RATE})
        last_inference_size = len(utterance)
        if text:
            print_live(
                f"{text}  ({detected_language or '?'}, {latency_ms:.0f}ms)",
                label="FINAL" if final else "LIVE",
            )
        if final:
            print()

    print(
        f"Listening with {args.model} / Transformers chunk mode; "
        f"chunk={args.chunk_ms}ms, silence={args.silence_ms}ms. Ctrl-C to stop."
    )
    try:
        import sounddevice as sd

        with sd.InputStream(
            samplerate=SAMPLE_RATE,
            channels=1,
            dtype="float32",
            blocksize=max(160, int(SAMPLE_RATE * 0.1)),
            device=args.input_device,
            callback=callback,
        ):
            while True:
                pending = np.concatenate((pending, audio_queue.get()))
                while len(pending) >= chunk_samples:
                    chunk, pending = pending[:chunk_samples], pending[chunk_samples:]
                    is_speech = float(np.sqrt(np.mean(chunk * chunk))) >= args.rms_threshold
                    if is_speech:
                        had_speech = True
                        silence_count = 0
                        utterance = np.concatenate((utterance, chunk))
                        if len(utterance) - last_inference_size >= rolling_samples:
                            infer_current(final=False)
                    elif had_speech:
                        utterance = np.concatenate((utterance, chunk))
                        silence_count += len(chunk)
                        if silence_count >= silence_samples:
                            infer_current(final=True)
                            utterance = np.zeros((0,), dtype=np.float32)
                            silence_count = 0
                            last_inference_size = 0
                            had_speech = False
    except KeyboardInterrupt:
        if had_speech:
            infer_current(final=True)
        print("Stopped.")
    finally:
        if stats:
            avg = statistics.mean(item["latency_ms"] for item in stats)
            print(
                f"Inference stats: {len(stats)} calls, average {avg:.0f}ms, "
                f"last RTF={(stats[-1]['latency_ms'] / 1000 / stats[-1]['audio_seconds']):.2f}"
            )


def run_vllm_live(
    args: argparse.Namespace,
    model: Any,
    np: Any,
    traditional_converter: Any | None,
) -> None:
    audio_queue: queue.Queue[Any] = queue.Queue(maxsize=100)
    step_samples = int(SAMPLE_RATE * args.chunk_ms / 1000)

    def callback(indata: Any, _frames: int, _time_info: Any, status: Any) -> None:
        if status:
            print(f"\n[audio] {status}", file=sys.stderr)
        try:
            audio_queue.put_nowait(indata[:, 0].copy())
        except queue.Full:
            print("\n[audio] inference is behind; dropping a microphone block", file=sys.stderr)

    state = model.init_streaming_state(
        unfixed_chunk_num=2,
        unfixed_token_num=5,
        chunk_size_sec=2.0,
    )
    pending = np.zeros((0,), dtype=np.float32)
    print(
        f"Listening with {args.model} / official vLLM streaming; "
        f"step={args.chunk_ms}ms. Ctrl-C to stop."
    )
    started = time.perf_counter()
    try:
        import sounddevice as sd

        with sd.InputStream(
            samplerate=SAMPLE_RATE,
            channels=1,
            dtype="float32",
            blocksize=max(160, int(SAMPLE_RATE * 0.1)),
            device=args.input_device,
            callback=callback,
        ):
            while True:
                pending = np.concatenate((pending, audio_queue.get()))
                while len(pending) >= step_samples:
                    chunk, pending = pending[:step_samples], pending[step_samples:]
                    model.streaming_transcribe(chunk, state)
                    if getattr(state, "text", None):
                        text = state.text
                        if traditional_converter is not None:
                            text = traditional_converter.convert(text)
                        print_live(
                            f"{text}  ({getattr(state, 'language', '?')})",
                            label="LIVE",
                        )
    except KeyboardInterrupt:
        model.finish_streaming_transcribe(state)
        print()
        text = getattr(state, "text", "")
        if traditional_converter is not None:
            text = traditional_converter.convert(text)
        print(f"[FINAL] {text}")
        print(f"Wall time: {time.perf_counter() - started:.1f}s")


def run_live(args: argparse.Namespace) -> None:
    np, _sd, _sf, torch, _qwen = require_runtime()
    traditional_converter = make_traditional_converter(args.traditional)
    if args.backend == "vllm":
        if not torch.cuda.is_available():
            raise SystemExit("vLLM streaming requires CUDA. Use the default chunk backend on CPU.")
        model, load_ms = load_vllm_model(
            MODEL_IDS[args.model],
            gpu_memory_utilization=args.gpu_memory_utilization,
        )
        print(f"Model loaded in {load_ms:.0f}ms.", file=sys.stderr)
        run_vllm_live(args, model, np, traditional_converter)
        return

    device = resolve_device(torch, args.device)
    model, load_ms = load_transformers_model(
        MODEL_IDS[args.model],
        device=device,
        dtype_name=args.dtype,
        max_new_tokens=256,
    )
    print(f"Model loaded in {load_ms:.0f}ms.", file=sys.stderr)
    args.traditional_converter = traditional_converter
    run_chunk_live(args, model, np)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Minimal microphone/WAV CLI for Qwen3-ASR")
    subparsers = parser.add_subparsers(dest="command", required=True)

    live = subparsers.add_parser("live", help="show rolling subtitles from the microphone")
    live.add_argument("--model", choices=MODEL_IDS, default="0.6B")
    live.add_argument("--backend", choices=("chunk", "vllm"), default="chunk")
    live.add_argument("--device", choices=("auto", "cpu", "cuda"), default="auto")
    live.add_argument(
        "--dtype",
        choices=("auto", "float16", "bfloat16", "float32"),
        default="auto",
    )
    live.add_argument(
        "--language",
        default=None,
        help="e.g. Cantonese; default is automatic detection",
    )
    live.add_argument(
        "--traditional",
        action="store_true",
        help="convert output to Hong Kong Traditional Chinese (OpenCC s2hk)",
    )
    live.add_argument("--chunk-ms", type=int, default=2000)
    live.add_argument("--rolling-ms", type=int, default=2000)
    live.add_argument("--silence-ms", type=int, default=700)
    live.add_argument("--rms-threshold", type=float, default=0.01)
    live.add_argument("--input-device", type=int, default=None)
    live.add_argument("--gpu-memory-utilization", type=float, default=0.8)
    live.set_defaults(func=run_live)

    benchmark = subparsers.add_parser("benchmark", help="compare inference speed on a WAV file")
    benchmark.add_argument("--audio", type=Path, required=True)
    benchmark.add_argument("--models", nargs="+", choices=MODEL_IDS, default=list(MODEL_IDS))
    benchmark.add_argument("--runs", type=int, default=3)
    benchmark.add_argument("--device", choices=("auto", "cpu", "cuda"), default="auto")
    benchmark.add_argument(
        "--dtype",
        choices=("auto", "float16", "bfloat16", "float32"),
        default="auto",
    )
    benchmark.add_argument("--language", default=None)
    benchmark.add_argument(
        "--traditional",
        action="store_true",
        help="convert transcript output to Hong Kong Traditional Chinese (OpenCC s2hk)",
    )
    benchmark.add_argument("--output", type=Path, default=None)
    benchmark.set_defaults(func=run_benchmark)
    return parser


if __name__ == "__main__":
    arguments = build_parser().parse_args()
    arguments.func(arguments)
