"""Which term is still missing, and the question to ask for it.

Gap questions are always answered by Party A and asked in A's language (rule 2.6.2).

Only what is missing is asked, in the scenario's order, one question at a time — but
terms that belong together are asked together when both are missing (construction:
"how much, and per day, week or month?"), so a deal needs as few turns as possible.
Every question carries its term's `kind` and, for fixed answers, `options` the screen
shows as buttons, so a yes/no or a day never needs a second try.
"""

from __future__ import annotations

from typing import Any, Optional, TypedDict

from app import scenarios, templates
from app.models import TERM_FIELDS, Deal, TermsBase

REQUIRED: list[str] = list(TERM_FIELDS)  # construction question order (contract 2.4)


class NextQuestion(TypedDict):
    field: str
    fields: list[str]
    text: str
    lang: str
    kind: str
    options: list[dict[str, Any]]


def missing(terms: TermsBase) -> list[str]:
    return terms.missing()


def status_for(terms: TermsBase) -> str:
    """drafting while anything is missing, confirming once everything is said."""
    return "drafting" if missing(terms) else "confirming"


def next_question(deal: Deal) -> Optional[NextQuestion]:
    if deal.status == "sealed":
        return None
    gaps = missing(deal.terms)
    if not gaps:
        return None
    scenario = scenarios.get(deal.deal_type)
    group = scenario.group_for(gaps[0], gaps)
    spec = scenarios.FIELDS[group[0]]
    lang = deal.parties.a.lang
    return {
        "field": group[0],
        "fields": list(group),
        "text": templates.question(group, lang),
        "lang": lang,
        "kind": spec.kind,
        # A grouped question (amount + unit) is answered by voice or typing, not buttons.
        "options": templates.options(spec, lang) if len(group) == 1 else [],
    }
