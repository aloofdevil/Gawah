"""Which term is still missing, and the question to ask for it.

Gap questions are always answered by Party A and asked in A's language (rule 2.6.2).
"""

from __future__ import annotations

from typing import Optional, TypedDict

from app.models import TERM_FIELDS, Deal, Terms
from app.templates import QUESTIONS

REQUIRED: list[str] = list(TERM_FIELDS)  # contract question order


class NextQuestion(TypedDict):
    field: str
    text: str
    lang: str


def missing(terms: Terms) -> list[str]:
    return [f for f in REQUIRED if getattr(terms, f) is None]


def status_for(terms: Terms) -> str:
    """drafting while anything is missing, confirming once everything is said."""
    return "drafting" if missing(terms) else "confirming"


def next_question(deal: Deal) -> Optional[NextQuestion]:
    if deal.status == "sealed":
        return None
    gaps = missing(deal.terms)
    if not gaps:
        return None
    field, lang = gaps[0], deal.parties.a.lang
    return {"field": field, "text": QUESTIONS[field][lang], "lang": lang}
