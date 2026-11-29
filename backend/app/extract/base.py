"""Extractor interface + selection.

P3's extract/llm.py provides get_extractor() (LLM when GEMINI_API_KEY is set, else rules).
Until that exists — or if it fails in any way — we fall back to the keyless RuleExtractor,
so keyless mode always works.
"""

from __future__ import annotations

import logging
from typing import Optional, Protocol, runtime_checkable

from app.extract.rules import RuleExtractor, merge_terms
from app.models import TermsBase
from app.scenarios import for_terms

log = logging.getLogger(__name__)


@runtime_checkable
class Extractor(Protocol):
    def extract(self, transcript: str, lang: str, mode: str,
                expected_field: Optional[str], terms: TermsBase) -> TermsBase: ...


_RULES = RuleExtractor()


def get_extractor() -> Extractor:
    try:
        from app.extract.llm import get_extractor as _p3_get_extractor  # P3
    except ImportError:
        return _RULES
    try:
        extractor = _p3_get_extractor()
    except Exception:  # never let extractor selection break a request
        log.exception("get_extractor() failed; using rules")
        return _RULES
    return extractor if isinstance(extractor, Extractor) else _RULES


def run_extraction(transcript: str, lang: str, mode: str,
                   expected_field: Optional[str], terms: TermsBase) -> TermsBase:
    """Extract with the configured extractor, then re-apply the merge policy ourselves so
    no extractor (e.g. an LLM) can overwrite a filled field outside a correction.

    An answer may only fill the question it answers: one term, or the terms asked
    together with it (rate + unit) while they are all still missing."""
    extractor = get_extractor()
    model = type(terms)
    try:
        out = extractor.extract(transcript, lang, mode, expected_field, terms)
        if not isinstance(out, model):
            out = model.model_validate(out if isinstance(out, dict) else out.model_dump())
    except Exception:
        if extractor is _RULES:
            raise
        log.exception("extractor failed; falling back to rules")
        out = _RULES.extract(transcript, lang, mode, expected_field, terms)
    heard = {f: v for f, v in out.model_dump().items() if v is not None and v != getattr(terms, f)}
    if expected_field:
        allowed = for_terms(terms).group_for(expected_field, terms.missing())
        heard = {f: v for f, v in heard.items() if f in allowed}
    return merge_terms(terms, heard, mode)
