"""Language packs: complete, consistent, and understood when spoken back."""

import re
import string
from typing import get_args

import pytest

from app import i18n, scenarios, templates
from app.confirm import detect
from app.extract.rules import normalize, parse_scenario
from app.models import Lang

CODES = i18n.CODES
NEW_FIELDS = [f for f in scenarios.FIELDS]


def _placeholders(text: str) -> set[str]:
    return {name for _, name, _, _ in string.Formatter().parse(text) if name}


def test_registry_matches_model_languages():
    assert set(CODES) == set(get_args(Lang))
    assert len(CODES) == 11 and CODES[0] == "en"


@pytest.mark.parametrize("lang", CODES)
def test_pack_is_complete(lang):
    """No pack leans on the English fallback: every string exists in its own language."""
    missing = []
    for key in ("money", "money_zero", "hours", "yes", "no", "today", "tomorrow"):
        missing += [] if i18n.has_text(lang, "values", key) else [f"values.{key}"]
    for day in ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"):
        missing += [] if i18n.has_text(lang, "values", "days", day) else [f"days.{day}"]
    for key in ("day", "week", "month"):
        missing += [] if i18n.has_text(lang, "values", "per", key) else [f"per.{key}"]
    for key in ("daily", "monthly", "weekly"):
        missing += [] if i18n.has_text(lang, "values", "schedule", key) else [f"schedule.{key}"]
    options = {o for spec in scenarios.FIELDS.values() for o in spec.options if o not in scenarios.WEEKDAYS}
    missing += [f"options.{o}" for o in options if not i18n.has_text(lang, "values", "options", o)]
    missing += [f"roles.{r}" for r in scenarios.ROLES if not i18n.has_text(lang, "roles", r)]
    for field in scenarios.FIELDS:
        for key in ("label", "q"):
            missing += [] if i18n.has_text(lang, "fields", field, key) else [f"fields.{field}.{key}"]
    missing += [] if i18n.has_text(lang, "fields", "rate_unit", "q") else ["fields.rate_unit.q"]
    for sid in scenarios.SCENARIOS:
        for key in ("name", "desc", "example"):
            missing += [] if i18n.has_text(lang, "scenarios", sid, key) else [f"scenarios.{sid}.{key}"]
    missing += [f"readback.{k}" for k in ("head", "line") if not i18n.has_text(lang, "readback", k)]
    assert not missing, missing


@pytest.mark.parametrize("lang", CODES)
def test_templates_use_the_right_placeholders(lang):
    assert _placeholders(i18n.text(lang, "values", "money")) == {"n"}
    assert _placeholders(i18n.text(lang, "values", "hours")) == {"n"}
    assert _placeholders(i18n.text(lang, "values", "schedule", "weekly")) == {"day"}
    assert _placeholders(i18n.text(lang, "readback", "head")) == {"scenario", "a", "role_a", "b", "role_b"}
    assert _placeholders(i18n.text(lang, "readback", "line")) == {"label", "value"}
    for field in scenarios.FIELDS:
        assert not _placeholders(i18n.text(lang, "fields", field, "q")), field


@pytest.mark.parametrize("lang", CODES)
def test_questions_are_in_their_own_script(lang):
    """A quick guard against a pack pasting English (or another script) in by mistake."""
    if lang == "en":
        return
    for field in scenarios.FIELDS:
        q = i18n.text(lang, "fields", field, "q")
        letters = [c for c in q if c.isalpha()]
        latin = sum("a" <= c.lower() <= "z" for c in letters)
        assert latin / len(letters) < 0.2, (field, q)


def test_missing_text_falls_back_to_english(monkeypatch):
    real = i18n.pack
    pack = dict(real("ta"))
    pack["fields"] = {k: v for k, v in pack["fields"].items() if k != "nights"}
    monkeypatch.setattr(i18n, "pack", lambda code: pack if code == "ta" else real(code))
    assert i18n.text("ta", "fields", "nights", "q") == i18n.text("en", "fields", "nights", "q")


@pytest.mark.parametrize("lang", CODES)
def test_yes_and_no_buttons_are_understood(lang):
    assert detect(i18n.text(lang, "values", "yes"), lang) == "yes"
    assert detect(i18n.text(lang, "values", "no"), lang) == "no"


def test_marathi_ho_is_yes_only_in_marathi():
    assert detect("हो", "mr") == "yes"
    assert detect("हो सकता है", "hi") == "unclear"  # Hindi "may be": never a consent


def _option_cases():
    for lang in CODES:
        for sid, sc in scenarios.SCENARIOS.items():
            for spec in sc.specs:
                for opt in templates.options(spec, lang):
                    yield pytest.param(lang, sid, spec.id, opt, id=f"{lang}-{sid}-{spec.id}-{opt['value']}")


@pytest.mark.parametrize("lang,sid,field,option", list(_option_cases()))
def test_every_button_answers_its_question(lang, sid, field, option):
    """Tapping a quick answer sends its label as the transcript: it must parse back to
    exactly the value it shows, in every language."""
    heard = parse_scenario(option["label"], scenarios.get(sid), [field], lang)
    assert heard.get(field) == option["value"], (option["label"], heard)


@pytest.mark.parametrize("text,value", [
    ("৮০০ টাকা", 800), ("૮૦૦ રૂપિયા", 800), ("੮੦੦ ਰੁਪਏ", 800), ("௮௦௦ ரூபாய்", 800),
    ("౮౦౦ రూపాయలు", 800), ("൮൦൦ രൂപ", 800), ("۸۰۰ روپے", 800), ("٨٠٠ روپے", 800),
])
def test_native_digits_in_every_script(text, value):
    assert parse_scenario(text, scenarios.get("wage"), ["rate"], None) == {"rate": value}


def test_urdu_spelling_variants_normalise_the_same():
    assert normalize("روپيه") == normalize("روپیہ")  # Arabic yeh/heh vs Urdu forms


def test_joiners_do_not_split_words():
    assert normalize("ಓವರ್‌ಟೈಮ್") == ["ಓವರ್ಟೈಮ್"]


@pytest.mark.parametrize("lang", CODES)
def test_every_readback_renders(lang):
    """A full deal in every scenario reads back with every term, and no {placeholder}."""
    from tests.test_scenarios import FULL, make_deal
    for sid, terms in FULL.items():
        text = templates.summary(make_deal(sid, lang, lang, **terms), lang)
        assert "{" not in text and "}" not in text
        assert re.search(r"\d", text), (sid, text)
        if sid != "wage" or lang not in templates.SENTENCE_LANGS:
            for field in terms:
                assert templates.label(field, lang) in text, (sid, field)
