"""Everything a person hears about the terms comes from here (contract rule 2.6.7).

No translation API, no AI: fixed sentences with the deal's values slotted in.
Hindi is written in Devanagari (browser hi-IN voices and Sarvam pronounce it correctly);
Kannada in Kannada script. Kannada strings must be checked by a native speaker.
"""

from __future__ import annotations

from typing import Any

from app import i18n, scenarios
from app.models import TERM_FIELDS, Deal, Terms

# hi / kn / en construction readbacks are hand-written full sentences (below), checked by
# native speakers. Every other language and scenario uses the generic "label: value" lines.
SENTENCE_LANGS = ("hi", "kn", "en")

# Construction questions, per field and language. The text itself lives in the language
# packs (app/i18n/<lang>.py, `fields.<field>.q`), so every language is edited in one place.
QUESTIONS: dict[str, dict[str, str]] = {
    field: {lang: i18n.text(lang, "fields", field, "q") for lang in i18n.CODES} for field in TERM_FIELDS
}

DAY_NAMES = {
    "monday": {"hi": "सोमवार", "kn": "ಸೋಮವಾರ", "en": "Monday"},
    "tuesday": {"hi": "मंगलवार", "kn": "ಮಂಗಳವಾರ", "en": "Tuesday"},
    "wednesday": {"hi": "बुधवार", "kn": "ಬುಧವಾರ", "en": "Wednesday"},
    "thursday": {"hi": "गुरुवार", "kn": "ಗುರುವಾರ", "en": "Thursday"},
    "friday": {"hi": "शुक्रवार", "kn": "ಶುಕ್ರವಾರ", "en": "Friday"},
    "saturday": {"hi": "शनिवार", "kn": "ಶನಿವಾರ", "en": "Saturday"},
    "sunday": {"hi": "रविवार", "kn": "ಭಾನುವಾರ", "en": "Sunday"},
}

_START = {
    "today": {"hi": "आज से", "kn": "ಇಂದಿನಿಂದ", "en": "today"},
    "tomorrow": {"hi": "कल से", "kn": "ನಾಳೆಯಿಂದ", "en": "tomorrow"},
}
_PER_UNIT = {
    "day": {"hi": "रोज़", "kn": "ದಿನಕ್ಕೆ", "en": "per day"},
    "week": {"hi": "हर हफ़्ते", "kn": "ವಾರಕ್ಕೆ", "en": "per week"},
    "month": {"hi": "हर महीने", "kn": "ತಿಂಗಳಿಗೆ", "en": "per month"},
}


def _start(value: str, lang: str) -> str:
    if value in _START:
        return _START[value][lang]
    day = DAY_NAMES[value][lang]
    return {"hi": f"{day} से", "kn": f"{day}ದಿಂದ", "en": f"on {day}"}[lang]


def _pay(value: str, lang: str) -> str:
    if value == "daily":
        return {"hi": "रोज़", "kn": "ಪ್ರತಿದಿನ", "en": "every day"}[lang]
    if value == "monthly":
        return {"hi": "हर महीने", "kn": "ಪ್ರತಿ ತಿಂಗಳು", "en": "every month"}[lang]
    day = DAY_NAMES[value.removeprefix("weekly_")][lang]
    return {"hi": f"हर {day}", "kn": f"ಪ್ರತಿ {day}", "en": f"every {day}"}[lang]


def _money(amount: int, lang: str) -> str:
    return {"hi": f"{amount} रुपये", "kn": f"{amount} ರೂಪಾಯಿ", "en": f"{amount} rupees"}[lang]


def _sentences(t: Terms, lang: str) -> list[str]:
    """One sentence per known term; unknown terms are skipped (summary is only read
    back once everything is filled, but this never crashes on a partial deal)."""
    out: list[str] = []
    if t.start_date is not None:
        out.append({"hi": f"काम {_start(t.start_date, lang)} शुरू होगा।",
                    "kn": f"ಕೆಲಸ {_start(t.start_date, lang)} ಶುರು.",
                    "en": f"Work starts {_start(t.start_date, lang)}."}[lang])
    if t.rate is not None:
        per = f" {_PER_UNIT[t.unit][lang]}" if t.unit else ""
        out.append({"hi": f"मज़दूरी {_money(t.rate, lang)}{per}।",
                    "kn": f"ಕೂಲಿ{per} {_money(t.rate, lang)}.",
                    "en": f"Wage {_money(t.rate, lang)}{per}."}[lang])
    if t.work_hours is not None:
        out.append({"hi": f"रोज़ {t.work_hours} घंटे काम।",
                    "kn": f"ದಿನಕ್ಕೆ {t.work_hours} ಗಂಟೆ ಕೆಲಸ.",
                    "en": f"{t.work_hours} hours of work a day."}[lang])
    if t.pay_schedule is not None:
        out.append({"hi": f"पैसे {_pay(t.pay_schedule, lang)} मिलेंगे।",
                    "kn": f"ಸಂಬಳ {_pay(t.pay_schedule, lang)}.",
                    "en": f"Paid {_pay(t.pay_schedule, lang)}."}[lang])
    if t.food_included is not None:
        if t.food_included:
            out.append({"hi": "खाना शामिल है।", "kn": "ಊಟ ಕೊಡಲಾಗುತ್ತದೆ.", "en": "Food is included."}[lang])
        else:
            out.append({"hi": "खाना शामिल नहीं है।", "kn": "ಊಟ ಇಲ್ಲ.", "en": "Food is not included."}[lang])
    if t.late_penalty_per_day is not None:
        if t.late_penalty_per_day > 0:
            amt = _money(t.late_penalty_per_day, lang)
            out.append({"hi": f"पैसे देर से मिलने पर हर दिन {amt} ज़्यादा।",
                        "kn": f"ಸಂಬಳ ತಡವಾದರೆ ದಿನಕ್ಕೆ {amt} ಹೆಚ್ಚು.",
                        "en": f"If payment is late, {amt} extra per day."}[lang])
        else:
            out.append({"hi": "पैसे देर से मिलने पर कोई जुर्माना नहीं।",
                        "kn": "ಸಂಬಳ ತಡವಾದರೆ ಯಾವುದೇ ದಂಡ ಇಲ್ಲ.",
                        "en": "No penalty for late payment."}[lang])
    return out


def summary(deal: Deal, lang: str) -> str:
    """The readback, e.g. (hi) "सुरेश और राजू के बीच सौदा: काम कल से शुरू होगा। ..."."""
    if deal.deal_type != "wage" or lang not in SENTENCE_LANGS:
        return generic_summary(deal, lang)
    a, b = deal.parties.a.name, deal.parties.b.name
    head = {"hi": f"{a} और {b} के बीच सौदा:",
            "kn": f"{a} ಮತ್ತು {b} ನಡುವಿನ ಒಪ್ಪಂದ:",
            "en": f"Deal between {a} and {b}:"}[lang]
    return " ".join([head, *_sentences(deal.terms, lang)])


# --------------------------------------------------------------------------- every scenario

def label(field: str, lang: str) -> str:
    return i18n.text(lang, "fields", field, "label")


def role_name(role: str, lang: str) -> str:
    return i18n.text(lang, "roles", role)


def scenario_text(scenario_id: str, key: str, lang: str) -> str:
    return i18n.text(lang, "scenarios", scenario_id, key)


def _day(value: str, lang: str) -> str:
    if value in ("today", "tomorrow"):
        return i18n.text(lang, "values", value)
    return i18n.text(lang, "values", "days", value)


def render(spec: scenarios.FieldSpec, value: Any, lang: str) -> str:
    """A term's value as it is spoken in `lang`: 800 -> "800 रुपये", True -> "हाँ"."""
    kind = spec.kind
    if kind == "money":
        return i18n.text(lang, "values", "money_zero") if value == 0 else \
            i18n.text(lang, "values", "money").format(n=value)
    if kind == "hours":
        return i18n.text(lang, "values", "hours").format(n=value)
    if kind == "count":
        return i18n.text(lang, "values", "options", "none") if value == 0 and spec.min == 0 else str(value)
    if kind == "bool":
        return i18n.text(lang, "values", "yes" if value else "no")
    if kind == "day":
        return _day(value, lang)
    if kind == "unit":
        return i18n.text(lang, "values", "per", value)
    if kind == "schedule":
        if value in ("daily", "monthly"):
            return i18n.text(lang, "values", "schedule", value)
        day = i18n.text(lang, "values", "days", value.removeprefix("weekly_"))
        return i18n.text(lang, "values", "schedule", "weekly").format(day=day)
    if kind == "choice":
        if value in DAY_NAMES:
            return i18n.text(lang, "values", "days", value)
        return i18n.text(lang, "values", "options", value)
    return str(value)


def generic_summary(deal: Deal, lang: str) -> str:
    """Heading, then one "label: value." line per term that has been said."""
    scenario = scenarios.get(deal.deal_type)
    a, b = deal.parties.a, deal.parties.b
    head = i18n.text(lang, "readback", "head").format(
        scenario=scenario_text(scenario.id, "name", lang),
        a=a.name, role_a=role_name(a.role, lang), b=b.name, role_b=role_name(b.role, lang))
    line = i18n.text(lang, "readback", "line")
    lines = [line.format(label=label(spec.id, lang), value=render(spec, getattr(deal.terms, spec.id), lang))
             for spec in scenario.specs if getattr(deal.terms, spec.id) is not None]
    return " ".join([head, *lines])


def question(fields: tuple[str, ...], lang: str) -> str:
    """The question for one term, or for a group asked together (rate + unit)."""
    key = "_".join(fields)
    if len(fields) > 1 and i18n.has_text(lang, "fields", key, "q"):
        return i18n.text(lang, "fields", key, "q")
    return i18n.text(lang, "fields", fields[0], "q")


def options(spec: scenarios.FieldSpec, lang: str) -> list[dict[str, Any]]:
    """Tap-to-answer buttons for a term: [{value, label}] in `lang`. The label is also
    what gets sent as the answer, and the recogniser understands it (tests check)."""
    out = []
    for value in scenarios.option_values(spec):
        if spec.kind == "money" and value == 0:
            text = i18n.text(lang, "values", "money_zero")
        elif spec.kind == "count" and value == 0:
            text = i18n.text(lang, "values", "options", "none")
        else:
            text = render(spec, value, lang)
        out.append({"value": value, "label": text})
    return out
