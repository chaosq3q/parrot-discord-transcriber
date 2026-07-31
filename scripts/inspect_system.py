from __future__ import annotations

import json
import platform
import shutil
import subprocess
import sys
from datetime import datetime, timezone
from pathlib import Path

import psutil


def command(*args: str) -> str | None:
    try:
        return subprocess.check_output(args, text=True, stderr=subprocess.STDOUT, timeout=15).strip()
    except (OSError, subprocess.SubprocessError):
        return None


def nvidia() -> dict:
    raw = command(
        "nvidia-smi",
        "--query-gpu=name,driver_version,memory.total,memory.used,memory.free,temperature.gpu",
        "--format=csv,noheader,nounits",
    )
    if not raw:
        return {"available": False}
    name, driver, total, used, free, temperature = [part.strip() for part in raw.splitlines()[0].split(",")]
    return {
        "available": True,
        "name": name,
        "driver": driver,
        "vram_total_mb": int(total),
        "vram_used_mb": int(used),
        "vram_free_mb": int(free),
        "temperature_c": int(temperature),
        "nvidia_smi": command("nvidia-smi", "--version"),
        "nvcc": command("nvcc", "--version"),
    }


def inspect() -> dict:
    disks = []
    for partition in psutil.disk_partitions(all=False):
        try:
            usage = psutil.disk_usage(partition.mountpoint)
        except OSError:
            continue
        disks.append(
            {
                "mount": partition.mountpoint,
                "filesystem": partition.fstype,
                "total_gb": round(usage.total / 1024**3, 1),
                "free_gb": round(usage.free / 1024**3, 1),
            }
        )
    memory = psutil.virtual_memory()
    return {
        "created_at": datetime.now(timezone.utc).isoformat(),
        "platform": platform.platform(),
        "cpu": platform.processor(),
        "physical_cores": psutil.cpu_count(logical=False),
        "logical_cores": psutil.cpu_count(logical=True),
        "ram_total_gb": round(memory.total / 1024**3, 1),
        "python": sys.version,
        "executables": {
            name: shutil.which(name)
            for name in ("python", "py", "node", "pnpm", "git", "docker", "ffmpeg", "nvcc")
        },
        "disks": disks,
        "gpu": nvidia(),
    }


def main() -> None:
    report = inspect()
    output = Path("reports/system-report.json")
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps(report, indent=2, ensure_ascii=False))
    print(f"\nReport written to {output.resolve()}")


if __name__ == "__main__":
    main()
