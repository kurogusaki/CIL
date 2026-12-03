import os
from pathlib import Path


def read_env_file(path: Path) -> dict[str, str]:
    values = {}
    if not path.exists():
        return values
    for raw_line in path.read_text(encoding="utf-8-sig").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in {"'", '"'}:
            value = value[1:-1]
        values[key] = value
    return values


def get_env_value(path: Path, name: str) -> str | None:
    file_value = read_env_file(path).get(name, "").strip()
    if file_value:
        return file_value
    environment_value = os.getenv(name, "").strip()
    return environment_value or None
