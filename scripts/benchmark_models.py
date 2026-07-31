from __future__ import annotations

import argparse
import json
import statistics
import subprocess
import time
import wave
from datetime import datetime, timezone
from pathlib import Path

import httpx
import psutil


def gpu_snapshot() -> dict:
    try:
        raw = subprocess.check_output(
            [
                "nvidia-smi",
                "--query-gpu=memory.used,memory.free,temperature.gpu,utilization.gpu",
                "--format=csv,noheader,nounits",
            ],
            text=True,
            timeout=10,
        )
        used, free, temperature, utilization = [
            int(value.strip()) for value in raw.splitlines()[0].split(",")
        ]
        return {
            "used_vram_mb": used,
            "free_vram_mb": free,
            "temperature_c": temperature,
            "gpu_utilization_percent": utilization,
        }
    except Exception as exc:
        return {"error": str(exc)}


def percentile(values: list[float], fraction: float) -> float | None:
    if not values:
        return None
    ordered = sorted(values)
    return ordered[min(round((len(ordered) - 1) * fraction), len(ordered) - 1)]


def qwen_benchmark(base_url: str, model: str, iterations: int) -> dict:
    latencies: list[float] = []
    failures: list[str] = []
    payload = {
        "model": model,
        "temperature": 0,
        "messages": [
            {
                "role": "system",
                "content": "Translate faithfully. Never answer or add facts. Return JSON only.",
            },
            {
                "role": "user",
                "content": 'Translate into English and return {"translated_text":"..."}. Text: 今日個 API latency 好穩定。',
            },
        ],
        "response_format": {
            "type": "json_schema",
            "json_schema": {
                "name": "translation_result",
                "strict": True,
                "schema": {
                    "type": "object",
                    "properties": {"translated_text": {"type": "string"}},
                    "required": ["translated_text"],
                    "additionalProperties": False,
                },
            },
        },
    }
    before = gpu_snapshot()
    with httpx.Client(timeout=120) as client:
        models = client.get(f"{base_url}/v1/models").json()
        for _ in range(iterations):
            started = time.perf_counter()
            try:
                response = client.post(f"{base_url}/v1/chat/completions", json=payload)
                response.raise_for_status()
                response.json()["choices"][0]["message"]["content"]
                latencies.append((time.perf_counter() - started) * 1000)
            except Exception as exc:
                failures.append(str(exc))
    return {
        "model": model,
        "advertised_models": [item["id"] for item in models.get("data", [])],
        "iterations": iterations,
        "successful_iterations": len(latencies),
        "average_latency_ms": statistics.mean(latencies) if latencies else None,
        "p95_latency_ms": percentile(latencies, 0.95),
        "failures": failures,
        "gpu_before": before,
        "gpu_after": gpu_snapshot(),
    }


def whisper_benchmark(audio_path: Path, model_name: str, compute_type: str, queued: int) -> dict:
    from faster_whisper import WhisperModel

    load_started = time.perf_counter()
    model = WhisperModel(model_name, device="cuda", compute_type=compute_type)
    load_ms = (time.perf_counter() - load_started) * 1000
    after_load = gpu_snapshot()
    with wave.open(str(audio_path), "rb") as wav:
        duration = wav.getnframes() / wav.getframerate()
    runs = []
    transcripts = []
    for _ in range(queued):
        started = time.perf_counter()
        segments, _info = model.transcribe(str(audio_path), beam_size=1, vad_filter=True)
        transcripts.append("".join(segment.text for segment in segments).strip())
        elapsed = time.perf_counter() - started
        runs.append({"latency_ms": elapsed * 1000, "real_time_factor": elapsed / duration})
    return {
        "model": model_name,
        "compute_type": compute_type,
        "audio_duration_seconds": duration,
        "load_time_ms": load_ms,
        "gpu_after_load": after_load,
        "runs": runs,
        "transcripts": transcripts,
        "gpu_after_inference": gpu_snapshot(),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Parrot local model benchmark")
    parser.add_argument("--lm-url", default="http://127.0.0.1:1234")
    parser.add_argument("--qwen-model", default="qwen3.5-2b")
    parser.add_argument("--iterations", type=int, default=20)
    parser.add_argument("--audio", type=Path)
    parser.add_argument("--whisper-model", default="large-v3")
    parser.add_argument("--compute-type", default="int8_float16")
    parser.add_argument("--queued", type=int, choices=(1, 2, 3), default=3)
    args = parser.parse_args()

    report = {
        "created_at": datetime.now(timezone.utc).isoformat(),
        "cpu_percent_at_start": psutil.cpu_percent(),
        "ram_percent_at_start": psutil.virtual_memory().percent,
        "qwen": qwen_benchmark(args.lm_url, args.qwen_model, args.iterations),
    }
    if args.audio:
        report["whisper"] = whisper_benchmark(
            args.audio, args.whisper_model, args.compute_type, args.queued
        )
    else:
        report["whisper"] = {
            "status": "skipped",
            "reason": "Pass --audio with a consented WAV sample to run Whisper scenarios.",
        }
    report["gpu_final"] = gpu_snapshot()
    output = Path("reports/model-benchmark.json")
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps(report, indent=2, ensure_ascii=False))
    print(f"\nReport written to {output.resolve()}")


if __name__ == "__main__":
    main()
