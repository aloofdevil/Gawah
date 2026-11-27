"""Everything a person hears about the terms comes from here (contract rule 2.6.7).

No translation API, no AI: fixed sentences with the deal's values slotted in.
Hindi is written in Devanagari (browser hi-IN voices and Sarvam pronounce it correctly);
Kannada in Kannada script. Kannada strings must be checked by a native speaker.
"""

from __future__ import annotations

from app.models import Deal, Terms

QUESTIONS: dict[str, dict[str, str]] = {
    "rate": {
        "hi": "मज़दूरी कितने रुपये तय हुई है? सिर्फ़ रकम बोलिए, जैसे 800 रुपये।",
        "kn": "ಕೂಲಿ ಎಷ್ಟು ರೂಪಾಯಿ? ಮೊತ್ತ ಮಾತ್ರ ಹೇಳಿ, ಉದಾಹರಣೆಗೆ 800 ರೂಪಾಯಿ.",
        "en": "How much is the wage? Just say the amount, like 800 rupees.",
    },
    "unit": {
        "hi": "यह रकम रोज़ की है, हफ़्ते की, या महीने की?",
        "kn": "ಈ ಮೊತ್ತ ದಿನಕ್ಕೋ, ವಾರಕ್ಕೋ, ಅಥವಾ ತಿಂಗಳಿಗೋ?",
        "en": "Is that per day, per week, or per month?",
    },
    "pay_schedule": {
        "hi": "पैसे कब मिलेंगे? रोज़, हर महीने, या हफ़्ते का कोई दिन, जैसे हर शनिवार?",
        "kn": "ಸಂಬಳ ಯಾವಾಗ ಕೊಡುತ್ತೀರಿ? ಪ್ರತಿದಿನ, ಪ್ರತಿ ತಿಂಗಳು, ಅಥವಾ ವಾರದ ಒಂದು ದಿನ, ಉದಾಹರಣೆಗೆ ಪ್ರತಿ ಶನಿವಾರ?",
        "en": "When will the money be paid? Daily, monthly, or on a day each week, like every Saturday?",
    },
    "work_hours": {
        "hi": "रोज़ कितने घंटे काम होगा? जैसे 8 घंटे।",
        "kn": "ದಿನಕ್ಕೆ ಎಷ್ಟು ಗಂಟೆ ಕೆಲಸ? ಉದಾಹರಣೆಗೆ 8 ಗಂಟೆ.",
        "en": "How many hours of work per day? For example, 8 hours.",
    },
    "food_included": {
        "hi": "क्या खाना मिलेगा? हाँ या नहीं बोलिए।",
        "kn": "ಊಟ ಕೊಡುತ್ತೀರಾ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಹೇಳಿ.",
        "en": "Is food included? Say yes or no.",
    },
    "late_penalty_per_day": {
        "hi": "पैसे देर से देने पर हर दिन कितना जुर्माना, यानी कितने रुपये ज़्यादा? रकम बोलिए, या 'कुछ नहीं' बोलिए।",
        "kn": "ಸಂಬಳ ತಡವಾದರೆ ದಿನಕ್ಕೆ ಎಷ್ಟು ದಂಡ, ಅಂದರೆ ಎಷ್ಟು ರೂಪಾಯಿ ಹೆಚ್ಚು? ಮೊತ್ತ ಹೇಳಿ, ಅಥವಾ 'ಏನೂ ಇಲ್ಲ' ಎನ್ನಿ.",
        "en": "If payment is late, how many rupees extra per day? Say an amount, or say 'nothing'.",
    },
    "start_date": {
        "hi": "काम कब से शुरू होगा? आज, कल, या कोई दिन, जैसे सोमवार।",
        "kn": "ಕೆಲಸ ಯಾವಾಗಿನಿಂದ ಶುರು? ಇಂದು, ನಾಳೆ, ಅಥವಾ ಯಾವುದಾದರೂ ದಿನ, ಉದಾಹರಣೆಗೆ ಸೋಮವಾರ.",
        "en": "When does the work start? Today, tomorrow, or a day like Monday?",
    },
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
    a, b = deal.parties.a.name, deal.parties.b.name
    head = {"hi": f"{a} और {b} के बीच सौदा:",
            "kn": f"{a} ಮತ್ತು {b} ನಡುವಿನ ಒಪ್ಪಂದ:",
            "en": f"Deal between {a} and {b}:"}[lang]
    return " ".join([head, *_sentences(deal.terms, lang)])
