from __future__ import annotations

import os
import threading
import time
from dataclasses import dataclass

import psutil


@dataclass
class GpuMetrics:
    name: str | None = None
    total_vram_mb: int | None = None
    used_vram_mb: int | None = None
    free_vram_mb: int | None = None
    utilization_percent: int | None = None
    temperature_c: int | None = None


class MetricsCollector:
    def __init__(self) -> None:
        self.started_at = time.time()
        self.gpu_error: str | None = None
        self._gpu_cache = GpuMetrics()
        self._gpu_cache_at = 0.0
        self._gpu_lock = threading.Lock()
        try:
            import pynvml

            pynvml.nvmlInit()
            self._pynvml = pynvml
            self._gpu = pynvml.nvmlDeviceGetHandleByIndex(0)
        except Exception as exc:
            self._pynvml = None
            self._gpu = None
            self.gpu_error = str(exc)

    def gpu(self) -> GpuMetrics:
        if not self._pynvml or self._gpu is None:
            return GpuMetrics()
        now = time.monotonic()
        with self._gpu_lock:
            if now - self._gpu_cache_at < 0.5:
                return self._gpu_cache
            info = self._pynvml.nvmlDeviceGetMemoryInfo(self._gpu)
            utilization = self._pynvml.nvmlDeviceGetUtilizationRates(self._gpu)
            self._gpu_cache = GpuMetrics(
                name=self._pynvml.nvmlDeviceGetName(self._gpu),
                total_vram_mb=round(info.total / 1024 / 1024),
                used_vram_mb=round(info.used / 1024 / 1024),
                free_vram_mb=round(info.free / 1024 / 1024),
                utilization_percent=int(utilization.gpu),
                temperature_c=int(
                    self._pynvml.nvmlDeviceGetTemperature(
                        self._gpu, self._pynvml.NVML_TEMPERATURE_GPU
                    )
                ),
            )
            self._gpu_cache_at = now
            return self._gpu_cache

    def snapshot(self) -> dict:
        vm = psutil.virtual_memory()
        gpu = self.gpu()
        return {
            "started_at_unix": self.started_at,
            "uptime_seconds": round(time.time() - self.started_at),
            "process_id": os.getpid(),
            "cpu_percent": psutil.cpu_percent(),
            "ram_percent": vm.percent,
            "ram_used_gb": round(vm.used / 1024**3, 2),
            "ram_total_gb": round(vm.total / 1024**3, 2),
            "gpu": gpu.__dict__,
            "gpu_error": self.gpu_error,
        }


metrics = MetricsCollector()
