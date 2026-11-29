"""Deal data model — mirrors contract Part 2.4, generalised to scenarios.

`None` on any term always and only means "not said yet".

`deal_type` names the scenario (app/scenarios.py). Each scenario has its own Terms
model; "wage" (construction) uses the original `Terms` below unchanged, so the
contract fixtures and earlier receipts keep validating and hashing the same.
"""

from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any, ClassVar, Literal, Optional, get_args

from pydantic import (
    BaseModel, ConfigDict, Field, SerializeAsAny, ValidationInfo, field_validator, model_validator,
)

# Keep in step with app/i18n.LANGUAGES (tests/test_i18n.py checks).
Lang = Literal["hi", "kn", "en", "ta", "te", "ml", "mr", "bn", "gu", "pa", "ur"]
PartyKey = Literal["a", "b"]
Status = Literal["drafting", "confirming", "sealed"]
Mode = Literal["initial", "answer", "correction"]

Unit = Literal["day", "week", "month"]
Weekday = Literal["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
PaySchedule = Literal[
    "daily",
    "monthly",
    "weekly_monday",
    "weekly_tuesday",
    "weekly_wednesday",
    "weekly_thursday",
    "weekly_friday",
    "weekly_saturday",
    "weekly_sunday",
]
StartDate = Literal[
    "today", "tomorrow", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"
]
TermField = Literal[
    "rate", "unit", "pay_schedule", "work_hours", "food_included", "late_penalty_per_day", "start_date"
]

# Question order (contract 2.4). gaps.py asks in exactly this order.
TERM_FIELDS: tuple[str, ...] = get_args(TermField)
LANGS: tuple[str, ...] = get_args(Lang)
WEEKDAYS: tuple[str, ...] = get_args(Weekday)

DEAL_ID_RE = re.compile(r"^d_[0-9a-f]{8}$")
MAX_NAME_LEN = 40
MAX_TRANSCRIPT_LEN = 2000
_CONTROL_CHARS = re.compile(r"[\x00-\x1f\x7f]")


def now_iso() -> str:
    """UTC timestamp, second precision, e.g. 2026-11-28T10:00:00Z."""
    return datetime.now(timezone.utc).replace(microsecond=0).strftime("%Y-%m-%dT%H:%M:%SZ")


class _Model(BaseModel):
    # forbid: unknown keys are a bug (or an LLM inventing fields), never silently kept.
    # validate_assignment: `deal.terms.rate = "abc"` raises instead of corrupting the record.
    model_config = ConfigDict(extra="forbid", validate_assignment=True)


def clean_name(value: str) -> str:
    value = " ".join(_CONTROL_CHARS.sub(" ", value).split())
    if not value:
        raise ValueError("name must not be empty")
    if len(value) > MAX_NAME_LEN:
        raise ValueError(f"name must be at most {MAX_NAME_LEN} characters")
    return value


class Party(_Model):
    name: str
    lang: Lang
    role: str  # one of the scenario's two roles; checked on Deal

    @field_validator("role")
    @classmethod
    def _known_role(cls, v: str) -> str:
        from app.scenarios import ROLES  # scenarios imports this module
        if v not in ROLES:
            raise ValueError(f"unknown role: {v}")
        return v

    @field_validator("name")
    @classmethod
    def _clean_name(cls, v: str) -> str:
        return clean_name(v)


class TermsBase(_Model):
    """Every scenario's Terms model derives from this. Field order = question order."""

    scenario_id: ClassVar[str] = ""

    def missing(self) -> list[str]:
        """Fields not said yet, in question order."""
        return [f for f in type(self).model_fields if getattr(self, f) is None]


class Terms(TermsBase):
    """The construction ("wage") terms, exactly as in contract 2.4."""

    scenario_id: ClassVar[str] = "wage"

    # strict ints/bools: no silent "true" -> True or True -> 1 coercion.
    rate: Optional[int] = Field(default=None, ge=1, le=1_000_000, strict=True)
    unit: Optional[Unit] = None
    pay_schedule: Optional[PaySchedule] = None
    work_hours: Optional[int] = Field(default=None, ge=1, le=24, strict=True)
    food_included: Optional[bool] = Field(default=None, strict=True)
    late_penalty_per_day: Optional[int] = Field(default=None, ge=0, le=1_000_000, strict=True)
    start_date: Optional[StartDate] = None


class YesNoPair(_Model):
    a: Optional[bool] = None
    b: Optional[bool] = None


class Parties(_Model):
    a: Party
    b: Party


class Transcript(_Model):
    party: PartyKey
    text: str = Field(max_length=MAX_TRANSCRIPT_LEN)
    lang: Lang
    mode: Mode
    field: Optional[str] = None
    at: str

    @field_validator("field")
    @classmethod
    def _known_field(cls, v: Optional[str]) -> Optional[str]:
        from app.scenarios import FIELDS
        if v is not None and v not in FIELDS:
            raise ValueError(f"unknown term: {v}")
        return v


class Seal(_Model):
    hash: str
    sealed_at: str


class Deal(_Model):
    id: str = Field(pattern=DEAL_ID_RE.pattern)
    deal_type: str = "wage"
    status: Status = "drafting"
    parties: Parties
    # The runtime class is the scenario's Terms model; SerializeAsAny dumps its fields.
    terms: SerializeAsAny[TermsBase] = Field(default_factory=dict, validate_default=True)
    consent: YesNoPair = Field(default_factory=YesNoPair)
    confirmations: YesNoPair = Field(default_factory=YesNoPair)
    transcripts: list[Transcript] = Field(default_factory=list)
    audio_hashes: list[str] = Field(default_factory=list)
    seal: Optional[Seal] = None
    created_at: str = Field(default_factory=now_iso)

    @field_validator("deal_type")
    @classmethod
    def _known_scenario(cls, v: str) -> str:
        from app.scenarios import SCENARIOS
        if v not in SCENARIOS:
            raise ValueError(f"unknown deal_type: {v}")
        return v

    @field_validator("terms", mode="before")
    @classmethod
    def _scenario_terms(cls, v: Any, info: ValidationInfo) -> TermsBase:
        from app.scenarios import get
        deal_type = info.data.get("deal_type")
        if deal_type is None:
            raise ValueError("terms need a valid deal_type")
        model = get(deal_type).terms_model
        if isinstance(v, model):
            return v
        if isinstance(v, BaseModel):
            v = v.model_dump()
        return model.model_validate(v)

    @model_validator(mode="after")
    def _roles_match_scenario(self) -> "Deal":
        from app.scenarios import get
        want = get(self.deal_type).roles
        if (self.parties.a.role, self.parties.b.role) != want:
            raise ValueError(f"a {self.deal_type} deal is between {want[0]} and {want[1]}")
        return self
