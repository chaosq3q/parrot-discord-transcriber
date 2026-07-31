from __future__ import annotations

import json
import threading
from datetime import datetime, timezone
from pathlib import Path


SUPPORTED_SPEAKER_LANGUAGES = {"yue", "zh", "en"}


class SpeakerLanguageStore:
    """Small, local-only language history keyed by Discord user ID."""

    def __init__(self, path: Path) -> None:
        self.path = path.resolve()
        self._lock = threading.RLock()
        self._data = self._read()

    def preferred(self, discord_user_id: str) -> str | None:
        with self._lock:
            user = self._data.get("users", {}).get(discord_user_id, {})
            counts = user.get("counts", {})
            candidates = {
                language: int(count)
                for language, count in counts.items()
                if language in SUPPORTED_SPEAKER_LANGUAGES and int(count) > 0
            }
            if not candidates:
                return None
            return max(candidates, key=lambda language: (candidates[language], language))

    def counts(self, discord_user_id: str) -> dict[str, int]:
        with self._lock:
            user = self._data.get("users", {}).get(discord_user_id, {})
            return {
                language: int(user.get("counts", {}).get(language, 0))
                for language in sorted(SUPPORTED_SPEAKER_LANGUAGES)
            }

    def record(self, discord_user_id: str, language: str | None) -> None:
        if not discord_user_id or language not in SUPPORTED_SPEAKER_LANGUAGES:
            return
        with self._lock:
            users = self._data.setdefault("users", {})
            user = users.setdefault(discord_user_id, {"counts": {}})
            counts = user.setdefault("counts", {})
            counts[language] = int(counts.get(language, 0)) + 1
            user["preferred"] = self.preferred(discord_user_id)
            user["updated_at"] = datetime.now(timezone.utc).isoformat()
            self._write()

    def _read(self) -> dict:
        if not self.path.is_file():
            return {"version": 1, "users": {}}
        try:
            payload = json.loads(self.path.read_text(encoding="utf-8"))
            if isinstance(payload, dict) and isinstance(payload.get("users"), dict):
                return payload
        except (OSError, ValueError, TypeError):
            pass
        return {"version": 1, "users": {}}

    def _write(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        temporary = self.path.with_suffix(f"{self.path.suffix}.tmp")
        temporary.write_text(
            json.dumps(self._data, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        temporary.replace(self.path)
