"""Language packs: every word the backend says, or listens for, per language.

One module per language (`hi.py`, `ta.py`, ...), each exporting `PACK`. A pack holds:

  values     how term values are spoken ("{n} रुपये", weekday names, yes/no ...)
  readback   the readback heading and the "label: value" line for generic scenarios
  roles      party role names (employer, farmer, doctor ...)
  fields     per term: a short `label` and the gap question `q`
  scenarios  per scenario: `name`, `desc`, `example` (a sample opening sentence)
  words      extra recogniser words for this language (merged into extract/rules.py)
  cues       per term: words that point at it in a free sentence ("nights", "रातें")

Anything missing from a pack falls back to English (`text()` below), so a partly
translated language degrades to English for that one string instead of failing.

To add a language: write `<code>.py` with a PACK, add one `Language(...)` line to
LANGUAGES, and add the code to `models.Lang`. tests/test_i18n.py then checks the
pack is complete and that every option it offers is understood when spoken back.
"""

from __future__ import annotations

import importlib
from dataclasses import dataclass
from functools import lru_cache
from typing import Any


@dataclass(frozen=True)
class Language:
    code: str
    native: str  # the name in its own script, shown in pickers
    english: str
    locale: str  # BCP-47 tag for browser speech and Sarvam
    rtl: bool = False
    sarvam: bool = True  # Sarvam AI speech supports this language


LANGUAGES: tuple[Language, ...] = (
    Language("en", "English", "English", "en-IN"),
    Language("hi", "हिंदी", "Hindi", "hi-IN"),
    Language("kn", "ಕನ್ನಡ", "Kannada", "kn-IN"),
    Language("ta", "தமிழ்", "Tamil", "ta-IN"),
    Language("te", "తెలుగు", "Telugu", "te-IN"),
    Language("ml", "മലയാളം", "Malayalam", "ml-IN"),
    Language("mr", "मराठी", "Marathi", "mr-IN"),
    Language("bn", "বাংলা", "Bengali", "bn-IN"),
    Language("gu", "ગુજરાતી", "Gujarati", "gu-IN"),
    Language("pa", "ਪੰਜਾਬੀ", "Punjabi", "pa-IN"),
    Language("ur", "اردو", "Urdu", "ur-IN", rtl=True, sarvam=False),
)

BY_CODE: dict[str, Language] = {lang.code: lang for lang in LANGUAGES}
CODES: tuple[str, ...] = tuple(BY_CODE)
FALLBACK = "en"


@lru_cache(maxsize=None)
def pack(code: str) -> dict[str, Any]:
    if code not in BY_CODE:
        raise KeyError(f"unknown language: {code}")
    return importlib.import_module(f"app.i18n.{code}").PACK


def _dig(data: Any, path: tuple[str, ...]) -> Any:
    for key in path:
        if not isinstance(data, dict) or key not in data:
            return None
        data = data[key]
    return data


def lookup(code: str, *path: str) -> Any:
    """The value at `path` in this language's pack, or None."""
    return _dig(pack(code), path)


def text(code: str, *path: str) -> str:
    """A string from this language's pack, falling back to English.
    Raises KeyError only if English is missing it too (a bug the tests catch)."""
    for lang in (code, FALLBACK):
        value = lookup(lang, *path)
        if isinstance(value, str) and value:
            return value
    raise KeyError(f"no text for {'.'.join(path)}")


def has_text(code: str, *path: str) -> bool:
    value = lookup(code, *path)
    return isinstance(value, str) and bool(value)
