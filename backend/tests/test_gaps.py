"""Gap questions + templates."""

import json
from pathlib import Path

import pytest

from app import gaps, templates
from app.models import TERM_FIELDS, Deal

CONTRACT = Path(__file__).resolve().parents[2] / "contract"


def _deal(lang_a="hi", lang_b="kn", **terms) -> Deal:
    return Deal.model_validate({
        "id": "d_8f2a1c3b",
        "parties": {"a": {"name": "Suresh", "lang": lang_a, "role": "employer"},
                    "b": {"name": "Raju", "lang": lang_b, "role": "worker"}},
        "terms": terms,
    })


def _fixture(name: str) -> Deal:
    path = CONTRACT / name
    if not path.exists():
        pytest.skip(f"contract/{name} not present")
    return Deal.model_validate_json(path.read_text(encoding="utf-8"))


def test_question_order_matches_contract():
    assert gaps.REQUIRED == ["rate", "unit", "pay_schedule", "work_hours", "food_included",
                             "late_penalty_per_day", "start_date"]


def test_first_question_asks_rate_and_unit_together_in_a_language():
    # Both missing: one question instead of two ("how much, and per day/week/month?").
    q = gaps.next_question(_deal())
    assert q["field"] == "rate" and q["fields"] == ["rate", "unit"] and q["lang"] == "hi"
    assert q["text"] == templates.question(("rate", "unit"), "hi") != templates.QUESTIONS["rate"]["hi"]


def test_rate_alone_when_unit_already_known():
    q = gaps.next_question(_deal(unit="day"))
    assert q == {"field": "rate", "fields": ["rate"], "text": templates.QUESTIONS["rate"]["hi"], "lang": "hi",
                 "kind": "money", "options": []}


def test_questions_always_in_party_a_language():
    assert gaps.next_question(_deal(lang_a="kn", lang_b="hi"))["lang"] == "kn"


def test_after_speak_fixture_asks_work_hours():
    assert gaps.next_question(_fixture("deal_after_speak.json"))["field"] == "work_hours"


def test_walks_through_every_field_in_order():
    deal, seen = _deal(), []
    values = {"rate": 800, "unit": "day", "pay_schedule": "daily", "work_hours": 8,
              "food_included": False, "late_penalty_per_day": 0, "start_date": "today"}
    while (q := gaps.next_question(deal)) is not None:
        seen.append(q["field"])
        setattr(deal.terms, q["field"], values[q["field"]])
    assert seen == list(TERM_FIELDS)
    assert gaps.status_for(deal.terms) == "confirming"


def test_false_and_zero_count_as_answered():
    deal = _deal(rate=800, unit="day", pay_schedule="daily", work_hours=8,
                 food_included=False, late_penalty_per_day=0, start_date="today")
    assert gaps.next_question(deal) is None


def test_no_question_on_sealed_deal():
    assert gaps.next_question(_fixture("deal_sealed.json")) is None


@pytest.mark.parametrize("field", TERM_FIELDS)
@pytest.mark.parametrize("lang", ["hi", "kn", "en"])
def test_every_question_exists(field, lang):
    assert templates.QUESTIONS[field][lang].strip()


def test_hindi_summary_is_devanagari_and_complete():
    text = templates.summary(_fixture("deal_confirming.json"), "hi")
    assert text.startswith("Suresh और Raju के बीच सौदा:")
    for part in ["कल से", "800 रुपये रोज़", "8 घंटे", "हर शनिवार", "खाना शामिल है", "50 रुपये"]:
        assert part in text


def test_kannada_summary():
    text = templates.summary(_fixture("deal_confirming.json"), "kn")
    for part in ["ನಾಳೆಯಿಂದ", "800 ರೂಪಾಯಿ", "8 ಗಂಟೆ", "ಪ್ರತಿ ಶನಿವಾರ", "ಊಟ"]:
        assert part in text


def test_summary_variants():
    deal = _deal(rate=5000, unit="week", pay_schedule="monthly", work_hours=10,
                 food_included=False, late_penalty_per_day=0, start_date="monday")
    en = templates.summary(deal, "en")
    assert "5000 rupees per week" in en and "every month" in en and "Food is not included" in en
    assert "No penalty" in en and "on Monday" in en
    assert "सोमवार से" in templates.summary(deal, "hi")
    assert "ಸೋಮವಾರದಿಂದ" in templates.summary(deal, "kn")


def test_summary_of_partial_deal_does_not_crash():
    assert templates.summary(_deal(rate=800), "kn")


def test_all_contract_fixtures_load():
    for name in ["deal_new.json", "deal_after_speak.json", "deal_confirming.json", "deal_sealed.json"]:
        deal = _fixture(name)
        assert deal.model_dump(mode="json") == json.loads((CONTRACT / name).read_text(encoding="utf-8"))
