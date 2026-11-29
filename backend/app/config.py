"""Runtime configuration: which providers are on, plus the shared rate limiter.

Every key is optional (contract 2.1). With none set the app runs fully keyless:
browser speech + the rule extractor. Keys are read from the environment on every
call, so tests (and a restarted container) see changes without re-importing.

The slowapi `limiter` lives here, not in main.py, so route modules can import it
without a circular import (main.py imports the routers).
"""

from __future__ import annotations

import os
from typing import Literal

from slowapi import Limiter
from starlette.requests import Request

from app import i18n

# Upstream services. Model names are overridable so a retired model never needs a code change.
SARVAM_BASE_URL = "https://api.sarvam.ai"
SARVAM_TIMEOUT_S = 15.0
GEMINI_MODEL_DEFAULT = "gemini-2.5-flash"
GEMINI_TIMEOUT_S = 5.0  # plan: any error or 5 s timeout -> rule extractor

# Abuse protection for the endpoints that cost money or CPU (plan P3 Sat 8-9).
RATE_LIMIT = "30/minute"

# Speech locales, from the language registry (app/i18n). Sarvam is asked only for the
# languages it supports; the rest stay on the browser's voice.
LANG_LOCALE: dict[str, str] = {lang.code: lang.locale for lang in i18n.LANGUAGES}
SARVAM_LANGS: frozenset[str] = frozenset(lang.code for lang in i18n.LANGUAGES if lang.sarvam)


def _env(name: str) -> str:
    # `KEY=` in an env_file arrives as an empty string; that means "not set".
    return os.environ.get(name, "").strip()


def sarvam_key() -> str:
    return _env("SARVAM_API_KEY")


def gemini_key() -> str:
    return _env("GEMINI_API_KEY")


def gemini_model() -> str:
    return _env("GEMINI_MODEL") or GEMINI_MODEL_DEFAULT


def has_sarvam() -> bool:
    return bool(sarvam_key())


def has_gemini() -> bool:
    return bool(gemini_key())


def public_config() -> dict[str, Literal["browser", "sarvam", "rules", "llm"]]:
    """GET /api/config. Never exposes the keys themselves."""
    voice = "sarvam" if has_sarvam() else "browser"
    return {"stt": voice, "tts": voice, "extractor": "llm" if has_gemini() else "rules"}


def client_ip(request: Request) -> str:
    """Rate-limit key. Behind Render's proxy every request comes from the proxy, so use
    the right-most X-Forwarded-For entry: that is the one the proxy itself appended, and
    a client cannot forge it (anything a client sends ends up further left)."""
    forwarded = request.headers.get("x-forwarded-for", "")
    hops = [h.strip() for h in forwarded.split(",") if h.strip()]
    if hops:
        return hops[-1]
    return request.client.host if request.client else "unknown"


# In-memory storage is correct for the single uvicorn process this app runs as.
limiter = Limiter(key_func=client_ip)
