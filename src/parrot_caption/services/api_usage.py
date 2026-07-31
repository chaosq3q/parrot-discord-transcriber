from __future__ import annotations

import asyncio
import math
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from typing import Any, Callable

from sqlalchemy import case, func, select

from ..models import ApiUsageEvent


@dataclass(slots=True)
class ApiUsageRecord:
    provider: str
    operation: str = "translation"
    model_name: str | None = None
    session_id: str | None = None
    segment_id: str | None = None
    translation_id: str | None = None
    source_language: str | None = None
    target_language: str | None = None
    status: str = "success"
    http_status: int | None = None
    source_characters: int = 0
    request_characters: int = 0
    response_characters: int = 0
    request_bytes: int = 0
    response_bytes: int = 0
    prompt_tokens: int | None = None
    completion_tokens: int | None = None
    total_tokens: int | None = None
    latency_ms: float = 0
    error_type: str | None = None
    created_at: datetime | None = None


class ApiUsageTracker:
    """Non-blocking producer with one batched SQLite writer."""

    def __init__(self, db_factory: Callable, *, batch_size: int = 50) -> None:
        self.db_factory = db_factory
        self.batch_size = batch_size
        self.queue: asyncio.Queue[ApiUsageRecord] = asyncio.Queue()
        self._task: asyncio.Task | None = None
        self._stopping = False
        self.write_failures = 0
        self.version = 0

    def start(self) -> None:
        if self._task is None:
            self._stopping = False
            # A Runtime may be started by a fresh event loop after a clean stop
            # (tests, embedded hosts, or in-process restart).
            self.queue = asyncio.Queue()
            self._task = asyncio.create_task(self._run(), name="api-usage-writer")

    def record(self, record: ApiUsageRecord) -> None:
        if not self._stopping:
            if record.created_at is None:
                record.created_at = datetime.now(timezone.utc)
            self.queue.put_nowait(record)

    async def stop(self) -> None:
        self._stopping = True
        if self._task:
            await self.queue.join()
            self._task.cancel()
            await asyncio.gather(self._task, return_exceptions=True)
            self._task = None

    async def _run(self) -> None:
        pending: list[ApiUsageRecord] = []
        while True:
            try:
                if not pending:
                    pending.append(await self.queue.get())
                deadline = asyncio.get_running_loop().time() + 0.2
                while len(pending) < self.batch_size:
                    timeout = deadline - asyncio.get_running_loop().time()
                    if timeout <= 0:
                        break
                    try:
                        pending.append(await asyncio.wait_for(self.queue.get(), timeout))
                    except TimeoutError:
                        break
                await asyncio.to_thread(self._write_batch, pending)
                for _ in pending:
                    self.queue.task_done()
                pending.clear()
            except asyncio.CancelledError:
                raise
            except Exception:
                self.write_failures += 1
                await asyncio.sleep(min(5.0, 0.25 * (2 ** min(self.write_failures, 4))))

    def _write_batch(self, records: list[ApiUsageRecord]) -> None:
        with self.db_factory() as db:
            db.add_all(
                [
                    ApiUsageEvent(
                        **{
                            key: value
                            for key, value in asdict(record).items()
                            if value is not None or key not in {"created_at"}
                        }
                    )
                    for record in records
                ]
            )
            db.commit()
        self.write_failures = 0
        self.version += 1


def _base_summary() -> dict[str, Any]:
    return {
        "requests": 0,
        "successful_requests": 0,
        "failed_requests": 0,
        "source_characters": 0,
        "request_characters": 0,
        "response_characters": 0,
        "request_bytes": 0,
        "response_bytes": 0,
        "prompt_tokens": 0,
        "completion_tokens": 0,
        "total_tokens": 0,
        "average_latency_ms": 0.0,
        "p95_latency_ms": 0.0,
        "last_request_at": None,
    }


def usage_summary(db, *, since: datetime | None = None, session_id: str | None = None) -> dict:
    filters = []
    if since is not None:
        filters.append(ApiUsageEvent.created_at >= since)
    if session_id is not None:
        filters.append(ApiUsageEvent.session_id == session_id)

    aggregate = db.execute(
        select(
            func.count(ApiUsageEvent.id),
            func.sum(case((ApiUsageEvent.status == "success", 1), else_=0)),
            func.sum(case((ApiUsageEvent.status != "success", 1), else_=0)),
            func.coalesce(func.sum(ApiUsageEvent.source_characters), 0),
            func.coalesce(func.sum(ApiUsageEvent.request_characters), 0),
            func.coalesce(func.sum(ApiUsageEvent.response_characters), 0),
            func.coalesce(func.sum(ApiUsageEvent.request_bytes), 0),
            func.coalesce(func.sum(ApiUsageEvent.response_bytes), 0),
            func.coalesce(func.sum(ApiUsageEvent.prompt_tokens), 0),
            func.coalesce(func.sum(ApiUsageEvent.completion_tokens), 0),
            func.coalesce(func.sum(ApiUsageEvent.total_tokens), 0),
            func.coalesce(func.avg(ApiUsageEvent.latency_ms), 0),
            func.max(ApiUsageEvent.created_at),
        ).where(*filters)
    ).one()
    result = _base_summary()
    keys = [
        "requests",
        "successful_requests",
        "failed_requests",
        "source_characters",
        "request_characters",
        "response_characters",
        "request_bytes",
        "response_bytes",
        "prompt_tokens",
        "completion_tokens",
        "total_tokens",
        "average_latency_ms",
        "last_request_at",
    ]
    result.update(dict(zip(keys, aggregate)))

    latencies = sorted(
        db.scalars(
            select(ApiUsageEvent.latency_ms)
            .where(*filters)
            .order_by(ApiUsageEvent.created_at.desc())
            .limit(10_000)
        )
    )
    if latencies:
        result["p95_latency_ms"] = latencies[math.ceil(len(latencies) * 0.95) - 1]
    result["average_latency_ms"] = round(float(result["average_latency_ms"] or 0), 1)
    result["p95_latency_ms"] = round(float(result["p95_latency_ms"] or 0), 1)
    if result["last_request_at"]:
        result["last_request_at"] = result["last_request_at"].isoformat()

    provider_rows = db.execute(
        select(
            ApiUsageEvent.provider,
            func.count(ApiUsageEvent.id),
            func.sum(case((ApiUsageEvent.status == "success", 1), else_=0)),
            func.sum(case((ApiUsageEvent.status != "success", 1), else_=0)),
            func.coalesce(func.sum(ApiUsageEvent.source_characters), 0),
            func.coalesce(func.sum(ApiUsageEvent.response_characters), 0),
            func.coalesce(func.sum(ApiUsageEvent.total_tokens), 0),
            func.coalesce(func.avg(ApiUsageEvent.latency_ms), 0),
        )
        .where(*filters)
        .group_by(ApiUsageEvent.provider)
        .order_by(func.count(ApiUsageEvent.id).desc())
    ).all()
    result["providers"] = [
        {
            "provider": row[0],
            "requests": row[1],
            "successful_requests": row[2] or 0,
            "failed_requests": row[3] or 0,
            "source_characters": row[4] or 0,
            "response_characters": row[5] or 0,
            "total_tokens": row[6] or 0,
            "average_latency_ms": round(float(row[7] or 0), 1),
        }
        for row in provider_rows
    ]
    return result
