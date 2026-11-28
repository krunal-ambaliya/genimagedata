"""Gemini vision wrapper: prompt + image -> parsed JSON, with retries and cache."""

from __future__ import annotations

import json
import logging
import re
import time
from pathlib import Path
from typing import Any, Optional

from config import (
    CACHE_DIR,
    GEMINI_API_KEY,
    GEMINI_FALLBACK_MODELS,
    GEMINI_MODEL,
    MAX_REQUESTS_PER_MINUTE,
    MAX_RETRIES,
    RATE_LIMIT_BACKOFF_SECONDS,
    RETIRED_GEMINI_MODELS,
)
from prompt import WATCH_PROMPT

logger = logging.getLogger(__name__)

_FENCE_RE = re.compile(r"^```(?:json)?\s*|\s*```$", flags=re.IGNORECASE)
_MIME_BY_SUFFIX = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".gif": "image/gif",
}


class GeminiError(RuntimeError):
    """Raised when Gemini cannot return usable JSON after retries."""


class RequestRateLimiter:
    """Pace outbound API calls to at most `max_per_minute` per rolling minute."""

    WINDOW_SECONDS = 60.0

    def __init__(self, max_per_minute: int = MAX_REQUESTS_PER_MINUTE) -> None:
        self.max_per_minute = max(1, int(max_per_minute))
        self.min_interval = self.WINDOW_SECONDS / self.max_per_minute
        self._started_at: list[float] = []

    def wait(self, clock=time.monotonic, sleeper=time.sleep) -> None:
        """Block until a request slot is free, then record the call."""
        while True:
            now = clock()
            cutoff = now - self.WINDOW_SECONDS
            self._started_at = [stamp for stamp in self._started_at if stamp > cutoff]

            sleep_for = 0.0
            if self._started_at:
                sleep_for = max(sleep_for, self.min_interval - (now - self._started_at[-1]))
            if len(self._started_at) >= self.max_per_minute:
                sleep_for = max(
                    sleep_for, self._started_at[0] + self.WINDOW_SECONDS - now
                )

            if sleep_for > 1e-9:
                logger.info(
                    "Pacing Gemini calls to %s/min; waiting %.1fs",
                    self.max_per_minute,
                    sleep_for,
                )
                sleeper(sleep_for)
                continue

            self._started_at.append(now)
            return


def cache_path_for(image_path: Path, cache_dir: Path = CACHE_DIR) -> Path:
    return cache_dir / f"{image_path.stem}.json"


def raw_cache_path_for(image_path: Path, cache_dir: Path = CACHE_DIR) -> Path:
    return cache_dir / f"{image_path.stem}.raw.txt"


def extract_json(text: str) -> dict[str, Any]:
    """Strip markdown fences and parse the first JSON object in `text`."""
    cleaned = _FENCE_RE.sub("", (text or "").strip())
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start == -1 or end == -1 or end <= start:
        raise ValueError("No JSON object found in model response")
    return json.loads(cleaned[start : end + 1])


def load_cached(image_path: Path, cache_dir: Path = CACHE_DIR) -> Optional[dict[str, Any]]:
    path = cache_path_for(image_path, cache_dir)
    if not path.exists():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        logger.warning("Corrupt cache file ignored: %s", path)
        return None
    return data if isinstance(data, dict) else None


def save_cached(image_path: Path, payload: dict[str, Any], cache_dir: Path = CACHE_DIR) -> Path:
    cache_dir.mkdir(parents=True, exist_ok=True)
    path = cache_path_for(image_path, cache_dir)
    path.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
    return path


def save_raw(image_path: Path, text: str, cache_dir: Path = CACHE_DIR) -> Path:
    cache_dir.mkdir(parents=True, exist_ok=True)
    path = raw_cache_path_for(image_path, cache_dir)
    path.write_text(text or "", encoding="utf-8")
    return path


def resolve_model_name(name: str | None) -> str:
    key = (name or "").strip()
    if key in RETIRED_GEMINI_MODELS:
        replacement = RETIRED_GEMINI_MODELS[key]
        logger.warning(
            "Model %s is retired for new API keys; using %s instead",
            key,
            replacement,
        )
        return replacement
    return key or GEMINI_FALLBACK_MODELS[0]


def model_candidates(preferred: str) -> list[str]:
    ordered = [preferred, *GEMINI_FALLBACK_MODELS]
    unique: list[str] = []
    for item in ordered:
        if item and item not in unique:
            unique.append(item)
    return unique


def _is_rate_limit(exc: BaseException) -> bool:
    message = str(exc).lower()
    name = exc.__class__.__name__.lower()
    return (
        "429" in message
        or "resource exhausted" in message
        or "rate limit" in message
        or "resourceexhausted" in name
    )


def _is_unavailable_model(exc: BaseException) -> bool:
    message = str(exc).lower()
    return (
        "no longer available" in message
        or "is not found" in message
        or "not found for api version" in message
        or ("404" in message and "model" in message)
    )


def _is_auth_error(exc: BaseException) -> bool:
    message = str(exc).lower()
    return (
        "401" in message
        or "403" in message
        or "api key not valid" in message
        or "invalid api key" in message
        or "permission denied" in message
    )


class GeminiClient:
    def __init__(
        self,
        api_key: str | None = None,
        model_name: str | None = None,
        max_retries: int = MAX_RETRIES,
        max_requests_per_minute: int = MAX_REQUESTS_PER_MINUTE,
    ) -> None:
        import os
        self.api_key = (api_key if api_key is not None else (os.getenv("GEMINI_API_KEY") or GEMINI_API_KEY)).strip()
        self.model_name = resolve_model_name(model_name or GEMINI_MODEL)
        self.max_retries = max(1, max_retries)
        self._limiter = RequestRateLimiter(max_requests_per_minute)
        self._client = None
        self._locked_model = False

    def configure(self) -> None:
        if not self.api_key:
            raise GeminiError(
                "GEMINI_API_KEY is missing. Copy .env.example to .env and add your key."
            )
        from google import genai

        self._client = genai.Client(api_key=self.api_key)

    @property
    def client(self):
        if self._client is None:
            self.configure()
        return self._client

    def analyze_watch(
        self,
        image_path: Path,
        cache_dir: Path = CACHE_DIR,
        use_cache: bool = True,
    ) -> dict[str, Any]:
        if use_cache:
            cached = load_cached(image_path, cache_dir)
            if cached is not None:
                logger.info("Cache hit for %s", image_path.name)
                return cached

        last_error: Exception | None = None
        candidates = [self.model_name] if self._locked_model else model_candidates(self.model_name)

        for model_name in candidates:
            try:
                parsed = self._analyze_with_model(image_path, model_name, cache_dir)
                if model_name != self.model_name:
                    logger.info("Switched Gemini model to %s", model_name)
                self.model_name = model_name
                self._locked_model = True
                return parsed
            except Exception as exc:  # noqa: BLE001
                last_error = exc
                if _is_unavailable_model(exc) and not self._locked_model:
                    logger.warning("Model %s unavailable, trying next fallback: %s", model_name, exc)
                    continue
                raise GeminiError(f"Failed to analyse {image_path.name}: {exc}") from exc

        raise GeminiError(
            f"Failed to analyse {image_path.name} after trying {candidates}: {last_error}"
        ) from last_error

    def _analyze_with_model(
        self,
        image_path: Path,
        model_name: str,
        cache_dir: Path,
    ) -> dict[str, Any]:
        last_error: Exception | None = None
        rate_limit_hits = 0

        for attempt in range(1, self.max_retries + 1):
            try:
                parsed = self._call_once(image_path, model_name)
                save_cached(image_path, parsed, cache_dir)
                return parsed
            except Exception as exc:  # noqa: BLE001
                last_error = exc
                save_raw(image_path, getattr(exc, "raw_text", str(exc)), cache_dir)

                if _is_unavailable_model(exc) or _is_auth_error(exc):
                    raise

                if _is_rate_limit(exc):
                    sleep_for = RATE_LIMIT_BACKOFF_SECONDS[
                        min(rate_limit_hits, len(RATE_LIMIT_BACKOFF_SECONDS) - 1)
                    ]
                    rate_limit_hits += 1
                    logger.warning(
                        "Rate limited on %s via %s (attempt %s/%s). Sleeping %ss",
                        image_path.name,
                        model_name,
                        attempt,
                        self.max_retries,
                        sleep_for,
                    )
                    time.sleep(sleep_for)
                    continue

                logger.warning(
                    "Gemini failed for %s via %s (attempt %s/%s): %s",
                    image_path.name,
                    model_name,
                    attempt,
                    self.max_retries,
                    exc,
                )
                if attempt < self.max_retries:
                    time.sleep(2)

        raise GeminiError(
            f"Failed to analyse {image_path.name} with {model_name} "
            f"after {self.max_retries} attempts: {last_error}"
        ) from last_error

    def _call_once(self, image_path: Path, model_name: str) -> dict[str, Any]:
        from google.genai import types

        mime_type = _MIME_BY_SUFFIX.get(image_path.suffix.lower(), "image/jpeg")
        image_part = types.Part.from_bytes(data=image_path.read_bytes(), mime_type=mime_type)
        self._limiter.wait()
        response = self.client.models.generate_content(
            model=model_name,
            contents=[WATCH_PROMPT, image_part],
            config=types.GenerateContentConfig(
                temperature=0.2,
                response_mime_type="application/json",
            ),
        )

        text = ""
        try:
            text = (response.text or "").strip()
        except Exception:  # noqa: BLE001 - blocked responses may have no .text
            text = str(response)

        try:
            return extract_json(text)
        except (ValueError, json.JSONDecodeError) as exc:
            error = ValueError(f"Malformed JSON: {exc}")
            error.raw_text = text  # type: ignore[attr-defined]
            raise error from exc
