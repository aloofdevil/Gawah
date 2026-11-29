"""Sarvam AI speech-to-text and text-to-speech (P3 Sat 3-5), for every language Sarvam
supports (app/i18n: `sarvam=True`; Urdu is not one of them).

Optional upgrade over browser speech: used only when SARVAM_API_KEY is set.
  * no key            -> VoiceError(400, "key not set")
  * Sarvam fails      -> VoiceError(502, "<what went wrong>"), never a crash
The key is only ever sent to Sarvam and never appears in an error message.

API: https://docs.sarvam.ai/api-reference-docs  (model and speaker are left to Sarvam's
defaults so a model retirement on their side does not break us).
"""

from __future__ import annotations

import base64
import binascii
import logging

import httpx

from app import config

log = logging.getLogger(__name__)

MAX_TTS_CHARS = 2500  # Sarvam's REST limit for one request


class VoiceError(Exception):
    def __init__(self, status: int, detail: str):
        super().__init__(detail)
        self.status = status
        self.detail = detail


def _key() -> str:
    key = config.sarvam_key()
    if not key:
        raise VoiceError(400, "key not set")
    return key


def _locale(lang: str) -> str:
    if lang not in config.SARVAM_LANGS or lang not in config.LANG_LOCALE:
        # The browser then speaks or listens instead (the frontend falls back on any error).
        raise VoiceError(400, f"unsupported language: {lang}")
    return config.LANG_LOCALE[lang]


def _upstream_message(response: httpx.Response) -> str:
    try:
        body = response.json()
    except ValueError:
        return f"speech service error ({response.status_code})"
    err = body.get("error") if isinstance(body, dict) else None
    msg = err.get("message") if isinstance(err, dict) else None
    if not msg and isinstance(body, dict):
        msg = body.get("message") or body.get("detail")
    return f"speech service error ({response.status_code}): {msg}" if isinstance(msg, str) and msg else \
        f"speech service error ({response.status_code})"


def _post(path: str, **kwargs) -> dict:
    headers = {"api-subscription-key": _key()}
    try:
        response = httpx.post(f"{config.SARVAM_BASE_URL}{path}", headers=headers,
                              timeout=config.SARVAM_TIMEOUT_S, **kwargs)
    except httpx.TimeoutException:
        raise VoiceError(502, "speech service timed out") from None
    except httpx.HTTPError as exc:
        log.warning("sarvam %s failed: %s", path, type(exc).__name__)
        raise VoiceError(502, "speech service unreachable") from None
    if response.status_code >= 400:
        raise VoiceError(502, _upstream_message(response))
    try:
        body = response.json()
    except ValueError:
        raise VoiceError(502, "speech service sent an invalid response") from None
    if not isinstance(body, dict):
        raise VoiceError(502, "speech service sent an invalid response")
    return body


def stt(audio: bytes, lang: str, filename: str = "speech.webm",
        content_type: str = "application/octet-stream") -> str:
    """Audio -> transcript text."""
    locale = _locale(lang)
    _key()  # fail with 400 before doing any work
    if not audio:
        raise VoiceError(400, "audio file is empty")
    body = _post("/speech-to-text",
                 files={"file": (filename or "speech.webm", audio, content_type or "application/octet-stream")},
                 data={"language_code": locale})
    text = body.get("transcript")
    if not isinstance(text, str):
        raise VoiceError(502, "speech service returned no transcript")
    return text.strip()


def tts(text: str, lang: str) -> bytes:
    """Text -> WAV bytes."""
    locale = _locale(lang)
    _key()
    text = (text or "").strip()
    if not text:
        raise VoiceError(400, "text must not be empty")
    if len(text) > MAX_TTS_CHARS:
        raise VoiceError(400, f"text must be at most {MAX_TTS_CHARS} characters")
    body = _post("/text-to-speech", json={"text": text, "language_code": locale})
    audios = body.get("audios")
    if not isinstance(audios, list) or not audios or not all(isinstance(a, str) for a in audios):
        raise VoiceError(502, "speech service returned no audio")
    try:
        # Long input comes back as several WAV chunks; the first is enough for our
        # short template sentences, and concatenating WAV files byte-wise is not valid WAV.
        return base64.b64decode(audios[0], validate=True)
    except (binascii.Error, ValueError):
        raise VoiceError(502, "speech service returned invalid audio") from None
