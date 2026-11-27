"""Yes / no / unclear detection for consent and confirmation.

Contract rule: any no-word wins ("haan nahi" = no). Works on romanized, Devanagari and
Kannada text. Never guesses — anything else is "unclear" and the app asks again.
"""

from __future__ import annotations

from typing import Literal

from app.extract.rules import has_no, has_yes, normalize

YesNo = Literal["yes", "no", "unclear"]


def detect(transcript: str) -> YesNo:
    tokens = normalize(transcript)
    if has_no(tokens):
        return "no"
    if has_yes(tokens):
        return "yes"
    return "unclear"
