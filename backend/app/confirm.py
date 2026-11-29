"""Yes / no / unclear detection for consent and confirmation.

Contract rule: any no-word wins ("haan nahi" = no). Works on romanized, Devanagari and
Kannada text. Never guesses — anything else is "unclear" and the app asks again.
"""

from __future__ import annotations

from typing import Literal, Optional

from app.extract.rules import has_no, has_yes, normalize

YesNo = Literal["yes", "no", "unclear"]


def detect(transcript: str, lang: Optional[str] = None) -> YesNo:
    """`lang` is the speaker's language: a few words are "yes" in one language only
    (Marathi हो is Hindi "be"), and only count when that person says them."""
    tokens = normalize(transcript)
    if has_no(tokens):
        return "no"
    if has_yes(tokens, lang):
        return "yes"
    return "unclear"
