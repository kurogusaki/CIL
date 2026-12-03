import re
import json
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable

from db import Database
from env_utils import get_env_value


class LLMError(RuntimeError):
    pass


def _http_error_detail(error: urllib.error.HTTPError) -> str:
    try:
        body = error.read(8192)
    except OSError:
        return "The provider rejected the request and returned no readable details."
    finally:
        error.close()
    try:
        payload = json.loads(body.decode("utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError):
        return "The provider rejected the request and returned no readable details."

    if not isinstance(payload, dict):
        return "The provider rejected the request and returned no readable details."

    details = payload.get("error", payload)
    if not isinstance(details, dict):
        return "The provider rejected the request and returned no readable details."

    parts = []
    message = details.get("message")
    if isinstance(message, str) and message.strip():
        parts.append(message.strip())
    for label in ("param", "code", "type"):
        value = details.get(label)
        if isinstance(value, str) and value.strip():
            parts.append(f"{label}={value.strip()}")

    detail = "; ".join(parts) or "The provider rejected the request."
    detail = re.sub(
        r"(?i)\b(?:sk-[A-Za-z0-9_-]{8,}|github_pat_[A-Za-z0-9_]{8,}|gh[pousr]_[A-Za-z0-9]{8,})\b",
        "[redacted]",
        detail,
    )
    return re.sub(r"[\r\n\t]+", " ", detail)[:600]


@dataclass(frozen=True)
class Provider:
    name: str
    base_url: str
    api_key_env: str
    model: str


class OpenAICompatibleClient:
    def __init__(
        self,
        providers: dict[str, dict],
        active_provider: str,
        fallback_provider: str | None,
        monthly_request_limit: int,
        database: Database,
        env_path: Path,
    ) -> None:
        self.providers = providers
        self.active_provider = active_provider
        self.fallback_provider = fallback_provider
        self.monthly_request_limit = monthly_request_limit
        self.database = database
        self.env_path = env_path

    def _api_key(self, env_name: str) -> str | None:
        return get_env_value(self.env_path, env_name)

    def is_provider_configured(self, name: str) -> bool:
        provider = self._provider(name)
        return not provider.api_key_env or bool(self._api_key(provider.api_key_env))

    def _provider(self, name: str) -> Provider:
        if name not in self.providers:
            raise LLMError(f"Unknown provider: {name}")
        settings = self.providers[name]
        return Provider(
            name=name,
            base_url=settings["base_url"].rstrip("/"),
            api_key_env=settings.get("api_key_env", ""),
            model=settings["model"],
        )

    def payload_preview(self, messages: Iterable[dict]) -> dict:
        return {
            "messages": list(messages),
            "note": "This preview contains only the data explicitly supplied to the request.",
        }

    def complete(self, messages: list[dict], timeout: int = 30) -> dict:
        if self.database.current_month_request_count() >= self.monthly_request_limit:
            raise LLMError(
                f"Monthly request limit of {self.monthly_request_limit} reached. "
                "No provider call was made."
            )

        names = [self.active_provider]
        if self.fallback_provider and self.fallback_provider not in names:
            names.append(self.fallback_provider)

        last_error: Exception | None = None
        for provider_name in names:
            provider = self._provider(provider_name)
            api_key = self._api_key(provider.api_key_env) if provider.api_key_env else None
            if provider.api_key_env and not api_key:
                error = LLMError(
                    f"{provider.name} is not configured: set {provider.api_key_env} in .env"
                )
                if last_error is None:
                    last_error = error
                continue

            for attempt in range(3):
                try:
                    body = {
                        "model": provider.model,
                        "messages": messages,
                        "temperature": 0.2,
                    }
                    request = urllib.request.Request(
                        f"{provider.base_url}/chat/completions",
                        data=json.dumps(body).encode("utf-8"),
                        method="POST",
                        headers={
                            "Content-Type": "application/json",
                            **({"Authorization": f"Bearer {api_key}"} if api_key else {}),
                        },
                    )
                    with urllib.request.urlopen(request, timeout=timeout) as response:
                        result = json.loads(response.read().decode("utf-8"))
                    self.database.record_request(provider.name, provider.model, True)
                    return {
                        "provider": provider.name,
                        "model": provider.model,
                        "content": result["choices"][0]["message"]["content"],
                    }
                except urllib.error.HTTPError as exc:
                    if exc.code == 429:
                        retry_after = exc.headers.get("Retry-After")
                        delay = float(retry_after) if retry_after else 2 ** attempt
                        last_error = LLMError(
                            f"{provider.name} rate-limited the request (HTTP 429). "
                            f"Backoff: {delay:g}s."
                        )
                        if attempt < 2:
                            time.sleep(delay)
                            continue
                    else:
                        last_error = LLMError(
                            f"{provider.name} returned HTTP {exc.code}: {_http_error_detail(exc)}"
                        )
                        if 400 <= exc.code < 500:
                            self.database.record_request(
                                provider.name,
                                provider.model,
                                False,
                            )
                            raise last_error
                    break
                except urllib.error.URLError as exc:
                    last_error = LLMError(f"{provider.name} connection failed: {exc.reason}")
                    break
                except (KeyError, json.JSONDecodeError) as exc:
                    last_error = LLMError(f"{provider.name} returned an unexpected response: {exc}")
                    break

        self.database.record_request(
            self.active_provider,
            self._provider(self.active_provider).model,
            False,
        )
        raise last_error or LLMError("The LLM request could not be completed.")
