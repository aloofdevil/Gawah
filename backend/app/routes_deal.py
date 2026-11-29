"""Deal endpoints (contract 2.5): create, read, consent, utterance, readback, confirm,
plus the scenario and language catalogue the frontend builds its menus from.

State rules (contract 2.6):
  * consent first — both parties must say yes before any terms; a "no" stops the deal
  * initial/answer come from Party A and only fill empty fields
  * correction (either party) overwrites and resets both confirmations
  * readback/confirm only once every term is filled; sealed deals are read-only
Every error is {"detail": "<message>"}.
"""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field, field_validator

from app import gaps, i18n, scenarios, store, templates
from app.config import RATE_LIMIT, limiter
from app.confirm import detect
from app.extract.base import run_extraction
from app.models import (
    MAX_TRANSCRIPT_LEN, Deal, Lang, Mode, Parties, Party, PartyKey, Transcript, clean_name, now_iso,
)
from app.scenarios import ScenarioId

router = APIRouter(prefix="/api", tags=["deals"])

# Bounds the size of one deal record (each utterance is stored and sealed).
MAX_TRANSCRIPTS = 200


# --------------------------------------------------------------------------- request bodies

class _Body(BaseModel):
    model_config = ConfigDict(extra="ignore")


class CreateDealIn(_Body):
    name_a: str
    lang_a: Lang
    name_b: str
    lang_b: Lang
    deal_type: ScenarioId = scenarios.DEFAULT  # optional: construction, as before scenarios

    @field_validator("name_a", "name_b")
    @classmethod
    def _name(cls, v: str) -> str:
        return clean_name(v)


class YesNoIn(_Body):
    party: PartyKey
    transcript: str = Field(default="", max_length=MAX_TRANSCRIPT_LEN)


class UtteranceIn(_Body):
    party: PartyKey
    transcript: str = Field(min_length=1, max_length=MAX_TRANSCRIPT_LEN)
    mode: Mode
    expected_field: Optional[str] = None

    @field_validator("expected_field")
    @classmethod
    def _known_field(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and v not in scenarios.FIELDS:
            raise ValueError(f"unknown term: {v}")
        return v

    @field_validator("transcript")
    @classmethod
    def _not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("transcript must not be empty")
        return v.strip()


# --------------------------------------------------------------------------- helpers

def _not_found() -> HTTPException:
    return HTTPException(status_code=404, detail="deal not found")


def _conflict(msg: str) -> HTTPException:
    return HTTPException(status_code=409, detail=msg)


def _update(deal_id: str, mutate):
    try:
        return store.update_deal(deal_id, mutate)
    except store.DealNotFound:
        raise _not_found() from None


def _require_open(deal: Deal) -> None:
    if deal.status == "sealed":
        raise _conflict("deal is sealed and can no longer change")
    if deal.consent.a is False or deal.consent.b is False:
        raise _conflict("deal stopped: consent was refused")


def _record(deal: Deal, party: str, text: str, mode: str, field: Optional[str] = None) -> None:
    if len(deal.transcripts) >= MAX_TRANSCRIPTS:
        raise _conflict("too many utterances on this deal")
    deal.transcripts.append(Transcript(
        party=party, text=text, lang=getattr(deal.parties, party).lang,
        mode=mode, field=field, at=now_iso(),
    ))


def _dump(deal: Deal) -> dict:
    return deal.model_dump(mode="json")


# --------------------------------------------------------------------------- endpoints

@router.get("/languages", tags=["meta"])
def list_languages() -> list[dict]:
    return [{"code": l.code, "native": l.native, "english": l.english, "locale": l.locale, "rtl": l.rtl}
            for l in i18n.LANGUAGES]


@router.get("/scenarios", tags=["meta"])
def list_scenarios(lang: Lang = Query("en")) -> list[dict]:
    """Every scenario, with its text in `lang` (English where a pack has a gap)."""
    out = []
    for sc in scenarios.SCENARIOS.values():
        out.append({
            "id": sc.id,
            "icon": sc.icon,
            "name": templates.scenario_text(sc.id, "name", lang),
            "description": templates.scenario_text(sc.id, "desc", lang),
            "example": templates.scenario_text(sc.id, "example", lang),
            "roles": {"a": {"id": sc.roles[0], "label": templates.role_name(sc.roles[0], lang)},
                      "b": {"id": sc.roles[1], "label": templates.role_name(sc.roles[1], lang)}},
            "fields": [{"id": spec.id, "kind": spec.kind, "label": templates.label(spec.id, lang),
                        "options": templates.options(spec, lang)} for spec in sc.specs],
        })
    return out


@router.post("/deals")
def create_deal(body: CreateDealIn) -> dict:
    role_a, role_b = scenarios.get(body.deal_type).roles
    deal = Deal(
        id=store.new_id(),
        deal_type=body.deal_type,
        parties=Parties(
            a=Party(name=body.name_a, lang=body.lang_a, role=role_a),
            b=Party(name=body.name_b, lang=body.lang_b, role=role_b),
        ),
    )
    store.save_deal(deal)
    return _dump(deal)


@router.get("/deals/{deal_id}")
def get_deal(deal_id: str) -> dict:
    deal = store.get_deal(deal_id)
    if deal is None:
        raise _not_found()
    return _dump(deal)


@router.post("/deals/{deal_id}/consent")
def consent(deal_id: str, body: YesNoIn) -> dict:
    results: list[str] = []

    def mutate(deal: Deal) -> None:
        _require_open(deal)
        result = detect(body.transcript, getattr(deal.parties, body.party).lang)
        results.append(result)
        if any(t.mode != "answer" or t.field is not None for t in deal.transcripts):
            raise _conflict("consent is closed: the deal is already being recorded")
        _record(deal, body.party, body.transcript, "answer")
        if result != "unclear":
            setattr(deal.consent, body.party, result == "yes")

    deal, _ = _update(deal_id, mutate)
    return {"result": results[0], "deal": _dump(deal)}


@router.post("/deals/{deal_id}/utterance")
@limiter.limit(RATE_LIMIT)
def utterance(deal_id: str, body: UtteranceIn, request: Request) -> dict:
    # `request` is accepted so P3's rate limiter (slowapi) can decorate this endpoint.
    def mutate(deal: Deal) -> None:
        _require_open(deal)
        if deal.consent.a is not True or deal.consent.b is not True:
            raise _conflict("both parties must give consent first")
        if body.mode != "correction" and body.party != "a":
            raise HTTPException(status_code=400, detail="only party a states the terms; use mode 'correction'")
        if body.expected_field is not None and body.expected_field not in type(deal.terms).model_fields:
            raise HTTPException(status_code=400, detail=f"{body.expected_field} is not a term of this deal")
        speaker_lang = getattr(deal.parties, body.party).lang
        _record(deal, body.party, body.transcript, body.mode, body.expected_field)
        deal.terms = run_extraction(body.transcript, speaker_lang, body.mode,
                                    body.expected_field, deal.terms)
        if body.mode == "correction":
            deal.confirmations.a = None
            deal.confirmations.b = None
        deal.status = gaps.status_for(deal.terms)

    deal, _ = _update(deal_id, mutate)
    return {"deal": _dump(deal), "next_question": gaps.next_question(deal)}


@router.get("/deals/{deal_id}/readback")
def readback(deal_id: str, party: PartyKey = Query(...)) -> dict:
    deal = store.get_deal(deal_id)
    if deal is None:
        raise _not_found()
    # sealed is allowed too: the Sealed screen builds the WhatsApp text from readbacks.
    if deal.status not in ("confirming", "sealed"):
        raise _conflict("deal is not complete yet; answer the remaining questions first")
    lang = getattr(deal.parties, party).lang
    return {"text": templates.summary(deal, lang), "lang": lang}


@router.post("/deals/{deal_id}/confirm")
def confirm(deal_id: str, body: YesNoIn) -> dict:
    results: list[str] = []

    def mutate(deal: Deal) -> None:
        _require_open(deal)
        if deal.status != "confirming":
            raise _conflict("deal is not complete yet; answer the remaining questions first")
        result = detect(body.transcript, getattr(deal.parties, body.party).lang)
        results.append(result)
        _record(deal, body.party, body.transcript, "answer")
        if result != "unclear":
            setattr(deal.confirmations, body.party, result == "yes")

    deal, _ = _update(deal_id, mutate)
    return {"result": results[0], "deal": _dump(deal)}
