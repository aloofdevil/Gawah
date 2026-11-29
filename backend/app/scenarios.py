"""Scenarios: the kinds of agreement Gawah can witness.

A scenario is data, not code: two party roles, an ordered list of terms, and which
terms may be asked together. Each term has a *kind* that decides how it is
validated, recognised in speech and spoken back:

  money     whole rupees (min 0 means "nothing" is a valid answer)
  count     a whole number within bounds
  hours     hours, 1-24
  bool      yes / no
  choice    one of a fixed set of options
  day       today | tomorrow | a weekday
  unit      day | week | month          (what a wage is per)
  schedule  daily | monthly | weekly_<day>

Every answer is one of a fixed set of values — no free text ever crosses languages
(contract 2.2). Words for each language live in app/i18n/<lang>.py.

To add a scenario: add its fields to FIELDS (if new), add a Scenario to SCENARIOS,
then give every language pack its `scenarios.<id>` text and any new `fields.<id>`.
tests/test_scenarios.py walks every scenario in every language.

The construction scenario keeps the id "wage" and the original Terms model, so the
contract fixtures and every receipt sealed before scenarios existed still verify.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from functools import cached_property
from typing import Any, Literal, Optional, get_args

from pydantic import Field, create_model

from app.models import PaySchedule, StartDate, Terms, TermsBase, Unit, WEEKDAYS


@dataclass(frozen=True)
class FieldSpec:
    id: str
    kind: str
    min: int = 1
    max: int = 1_000_000
    options: tuple[str, ...] = ()
    # The scenario's main amount: a bare rupee figure in a free sentence goes here.
    primary: bool = False

    @property
    def zero_ok(self) -> bool:
        return self.kind in ("money", "count") and self.min == 0


def _money(id: str, zero: bool = False, primary: bool = False) -> FieldSpec:
    return FieldSpec(id, "money", min=0 if zero else 1, primary=primary)


def _count(id: str, lo: int, hi: int) -> FieldSpec:
    return FieldSpec(id, "count", min=lo, max=hi)


_WEEKDAY_OFF = (*WEEKDAYS, "none")

FIELDS: dict[str, FieldSpec] = {f.id: f for f in (
    # construction (contract 2.4) — the original seven
    _money("rate", primary=True),
    FieldSpec("unit", "unit"),
    FieldSpec("pay_schedule", "schedule"),
    FieldSpec("work_hours", "hours", 1, 24),
    FieldSpec("food_included", "bool"),
    _money("late_penalty_per_day", zero=True),
    FieldSpec("start_date", "day"),
    # crop sale
    _money("price_per_quintal", primary=True),
    _count("quantity_quintals", 1, 100_000),
    FieldSpec("transport_by", "choice", options=("buyer", "seller")),
    _count("payment_within_days", 0, 365),
    FieldSpec("delivery_date", "day"),
    # household work
    _money("monthly_salary", primary=True),
    FieldSpec("weekly_off", "choice", options=_WEEKDAY_OFF),
    _count("paid_leave_days", 0, 31),
    _count("pay_day", 1, 31),
    # goods transport
    _money("fare", primary=True),
    _money("advance", zero=True),
    FieldSpec("loading_included", "bool"),
    _money("waiting_charge_per_hour", zero=True),
    # clinic instructions
    _count("doses_per_day", 1, 12),
    _count("tablets_per_dose", 1, 10),
    FieldSpec("with_food", "choice", options=("before_food", "after_food", "any_time")),
    _count("course_days", 1, 365),
    _count("follow_up_after_days", 0, 365),
    # room booking
    _money("room_rate_per_night", primary=True),
    _count("nights", 1, 365),
    _count("guests", 1, 50),
    FieldSpec("breakfast_included", "bool"),
    FieldSpec("check_in", "day"),
    # shop order
    _money("price", primary=True),
    _count("quantity", 1, 100_000),
    _count("warranty_months", 0, 120),
    # tuition
    _money("monthly_fee", primary=True),
    _count("classes_per_week", 1, 14),
    FieldSpec("class_hours", "hours", 1, 12),
    # factory shift
    _money("overtime_rate_per_hour", zero=True),
    FieldSpec("safety_gear", "bool"),
    # injury support
    FieldSpec("treatment_paid", "bool"),
    _count("paid_rest_days", 0, 365),
    _money("compensation", zero=True, primary=True),
)}

# Construction's own fields: these use the original, heavily tested extractor.
WAGE_FIELDS: frozenset[str] = frozenset(Terms.model_fields)


@dataclass(frozen=True)
class Scenario:
    id: str
    icon: str
    roles: tuple[str, str]  # (party a, party b); a states the terms
    fields: tuple[str, ...]  # question order
    # Terms asked in one question when all of them are still missing.
    groups: tuple[tuple[str, ...], ...] = ()
    # Only for "wage": the hand-written contract model.
    model: Optional[type[TermsBase]] = field(default=None, compare=False)

    @cached_property
    def specs(self) -> tuple[FieldSpec, ...]:
        return tuple(FIELDS[f] for f in self.fields)

    @cached_property
    def terms_model(self) -> type[TermsBase]:
        if self.model is not None:
            return self.model
        defs: dict[str, Any] = {spec.id: _annotation(spec) for spec in self.specs}
        cls = create_model(f"Terms_{self.id}", __base__=TermsBase, **defs)
        cls.scenario_id = self.id
        return cls

    def group_for(self, field_id: str, missing: list[str]) -> tuple[str, ...]:
        """The fields one question about `field_id` covers, given what is still missing."""
        for group in self.groups:
            if group[0] == field_id and all(f in missing for f in group):
                return group
        return (field_id,)


def _annotation(spec: FieldSpec) -> tuple[Any, Any]:
    if spec.kind in ("money", "count", "hours"):
        return Optional[int], Field(default=None, ge=spec.min, le=spec.max, strict=True)
    if spec.kind == "bool":
        return Optional[bool], Field(default=None, strict=True)
    if spec.kind == "choice":
        return Optional[Literal[spec.options]], None  # type: ignore[valid-type]
    if spec.kind == "day":
        return Optional[StartDate], None
    if spec.kind == "unit":
        return Optional[Unit], None
    if spec.kind == "schedule":
        return Optional[PaySchedule], None
    raise ValueError(f"unknown kind {spec.kind}")


SCENARIOS: dict[str, Scenario] = {s.id: s for s in (
    Scenario("wage", "🏗️", ("employer", "worker"),
             ("rate", "unit", "pay_schedule", "work_hours", "food_included", "late_penalty_per_day",
              "start_date"),
             groups=(("rate", "unit"),), model=Terms),
    Scenario("farm", "🌾", ("trader", "farmer"),
             ("price_per_quintal", "quantity_quintals", "transport_by", "payment_within_days",
              "delivery_date")),
    Scenario("domestic", "🏠", ("household", "worker"),
             ("monthly_salary", "work_hours", "weekly_off", "paid_leave_days", "pay_day", "start_date")),
    Scenario("transport", "🚚", ("customer", "transporter"),
             ("fare", "advance", "loading_included", "waiting_charge_per_hour", "delivery_date")),
    Scenario("clinic", "🩺", ("doctor", "patient"),
             ("doses_per_day", "tablets_per_dose", "with_food", "course_days", "follow_up_after_days")),
    Scenario("hotel", "🏨", ("hotel", "guest"),
             ("room_rate_per_night", "nights", "guests", "breakfast_included", "advance", "check_in")),
    Scenario("shop", "🛍️", ("shopkeeper", "customer"),
             ("price", "quantity", "advance", "delivery_date", "warranty_months")),
    Scenario("tuition", "📚", ("teacher", "guardian"),
             ("monthly_fee", "classes_per_week", "class_hours", "pay_day", "start_date")),
    Scenario("factory", "🏭", ("supervisor", "worker"),
             ("rate", "unit", "work_hours", "overtime_rate_per_hour", "safety_gear", "pay_schedule",
              "start_date"),
             groups=(("rate", "unit"),)),
    Scenario("injury", "🚑", ("employer", "worker"),
             ("treatment_paid", "paid_rest_days", "compensation")),
)}

DEFAULT = "wage"
ROLES: frozenset[str] = frozenset(r for s in SCENARIOS.values() for r in s.roles)
KINDS = ("money", "count", "hours", "bool", "choice", "day", "unit", "schedule")
ScenarioId = Literal[tuple(SCENARIOS)]  # type: ignore[valid-type]


def get(scenario_id: str) -> Scenario:
    return SCENARIOS[scenario_id]


def for_terms(terms: TermsBase) -> Scenario:
    return SCENARIOS[type(terms).scenario_id]


# Every value a term can take, per kind — used for quick-answer buttons and tests.
_DAY_VALUES = get_args(StartDate)
_UNIT_VALUES = get_args(Unit)
_SCHEDULE_VALUES = get_args(PaySchedule)


def option_values(spec: FieldSpec) -> tuple[Any, ...]:
    """The fixed answers a term offers as buttons (empty for numbers)."""
    if spec.kind == "bool":
        return (True, False)
    if spec.kind == "choice":
        return spec.options
    if spec.kind == "day":
        return _DAY_VALUES
    if spec.kind == "unit":
        return _UNIT_VALUES
    if spec.kind == "schedule":
        return _SCHEDULE_VALUES
    if spec.zero_ok:
        return (0,)
    return ()


assert all(f in FIELDS for s in SCENARIOS.values() for f in s.fields)
assert all(g[0] in s.fields for s in SCENARIOS.values() for g in s.groups)
