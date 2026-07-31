from __future__ import annotations

import os
import tempfile
from pathlib import Path


def update_env(values: dict[str, str], path: Path = Path(".env")) -> None:
    """Atomically update selected .env values without exposing existing secrets."""
    lines = path.read_text(encoding="utf-8").splitlines() if path.exists() else []
    remaining = dict(values)
    output: list[str] = []
    for line in lines:
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or "=" not in line:
            output.append(line)
            continue
        key = line.split("=", 1)[0].strip()
        if key in remaining:
            output.append(f"{key}={remaining.pop(key)}")
        else:
            output.append(line)
    output.extend(f"{key}={value}" for key, value in remaining.items())
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(
        "w",
        encoding="utf-8",
        newline="\n",
        delete=False,
        dir=path.parent,
        prefix=".parrot-env-",
    ) as handle:
        handle.write("\n".join(output) + "\n")
        temporary = Path(handle.name)
    os.replace(temporary, path)
