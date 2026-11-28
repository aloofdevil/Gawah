"""Keyless, rule-based term extractor for hi / kn / en.

Real speech arrives in three scripts: Chrome hi-IN STT returns Devanagari, kn-IN returns
Kannada script, and typed input is often romanized Hinglish. Every word list therefore
carries all three forms. All lists are tried for every utterance regardless of `lang`
(people code-mix, and a correction may come from the other party).

Matching rules
  * Latin / Devanagari words match whole tokens ("ha" never matches inside "hafta").
  * Entries ending in "*" are stems and match by prefix — needed for Kannada, which
    glues suffixes on (ದಿನಕ್ಕೆ, ನಾಳೆಯಿಂದ, ಶನಿವಾರದಂದು).
  * Nothing is guessed: anything not clearly heard stays None and gets asked again.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass
from typing import Iterable, Optional

from app.models import MAX_TRANSCRIPT_LEN, TERM_FIELDS, WEEKDAYS, Terms

# --------------------------------------------------------------------------- normalize

_DIGITS = str.maketrans("०१२३४५६७८९೦೧೨೩೪೫೬೭೮೯", "01234567890123456789")
_NUKTA = "़"
_CHANDRABINDU, _ANUSVARA = "ँ", "ं"


def normalize(text: str) -> list[str]:
    """Lower-case, unify digits and spelling variants, return tokens."""
    t = unicodedata.normalize("NFC", text or "")[:MAX_TRANSCRIPT_LEN]
    t = unicodedata.normalize("NFD", t).replace(_NUKTA, "")  # ज़ -> ज, ड़ -> ड
    t = unicodedata.normalize("NFC", t).lower().translate(_DIGITS)
    t = t.replace(_CHANDRABINDU, _ANUSVARA)  # हाँ -> हां
    t = re.sub(r"(?<=\d)[,_](?=\d{3})", "", t)  # 1,000 -> 1000
    t = t.replace("₹", " ₹ ")
    t = re.sub(r"(\d)(?=[^\d\s])", r"\1 ", t)  # 800rs -> 800 rs
    t = re.sub(r"(?<=[^\d\s])(\d)", r" \1", t)  # rs800 -> rs 800
    # Keep letters, combining marks (Indic vowel signs!), digits and ₹; everything else splits.
    # (Python's \w would split रुपये at its vowel signs.)
    chars = [c if (c == "₹" or unicodedata.category(c)[0] in "LMN") else " " for c in t]
    return "".join(chars).split()


class Lexicon:
    """A set of words; entries ending in '*' match as prefixes (stems)."""

    def __init__(self, words: Iterable[str]):
        self.exact: set[str] = set()
        stems: list[str] = []
        for w in words:
            if w.endswith("*"):
                stems.append("".join(normalize(w[:-1])))
            else:
                self.exact.add("".join(normalize(w)))
        self.stems: tuple[str, ...] = tuple(s for s in stems if s)

    def __contains__(self, token: str) -> bool:
        return token in self.exact or (bool(self.stems) and token.startswith(self.stems))


# --------------------------------------------------------------------------- word lists

# Small numbers. "Weak" words double as ordinary words ("do" = give, "saath" = with) and
# only count when a multiplier or a money/hours/unit word sits right next to them.
NUMBER_WORDS: dict[str, float] = {
    # romanized Hindi
    "ek": 1, "do": 2, "teen": 3, "tin": 3, "char": 4, "chaar": 4, "paanch": 5, "panch": 5,
    "chhe": 6, "chhah": 6, "che": 6, "chah": 6, "cheh": 6, "saat": 7, "aath": 8, "aat": 8,
    "nau": 9, "das": 10, "gyarah": 11, "barah": 12, "baarah": 12, "terah": 13, "chaudah": 14,
    "pandrah": 15, "solah": 16, "satrah": 17, "atharah": 18, "unnis": 19, "bees": 20, "pachees": 25,
    "pachchis": 25, "tees": 30, "chalees": 40, "chalis": 40, "pachaas": 50, "pachas": 50,
    "saath": 60, "sattar": 70, "assi": 80, "nabbe": 90,
    "dedh": 1.5, "dhai": 2.5, "dhaai": 2.5, "adhai": 2.5,
    # Devanagari
    "एक": 1, "दो": 2, "तीन": 3, "चार": 4, "पांच": 5, "छह": 6, "छः": 6, "छे": 6, "सात": 7, "आठ": 8,
    "नौ": 9, "दस": 10, "ग्यारह": 11, "बारह": 12, "तेरह": 13, "चौदह": 14, "पंद्रह": 15, "सोलह": 16,
    "सत्रह": 17, "अठारह": 18, "उन्नीस": 19, "बीस": 20, "पच्चीस": 25, "तीस": 30, "चालीस": 40,
    "पचास": 50, "साठ": 60, "सत्तर": 70, "अस्सी": 80, "नब्बे": 90, "डेढ": 1.5, "ढाई": 2.5,
    # Kannada
    "ಒಂದು": 1, "ಎರಡು": 2, "ಮೂರು": 3, "ನಾಲ್ಕು": 4, "ಐದು": 5, "ಆರು": 6, "ಏಳು": 7, "ಎಂಟು": 8,
    "ಒಂಬತ್ತು": 9, "ಹತ್ತು": 10, "ಹನ್ನೆರಡು": 12, "ಹದಿನೈದು": 15, "ಇಪ್ಪತ್ತು": 20, "ಇಪ್ಪತ್ತೈದು": 25,
    "ಮೂವತ್ತು": 30, "ನಲವತ್ತು": 40, "ಐವತ್ತು": 50, "ಅರವತ್ತು": 60, "ಎಪ್ಪತ್ತು": 70, "ಎಂಬತ್ತು": 80,
    "ಎಂಭತ್ತು": 80, "ತೊಂಬತ್ತು": 90,
    # English
    "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8,
    "nine": 9, "ten": 10, "twelve": 12, "fifteen": 15, "twenty": 20, "thirty": 30, "forty": 40,
    "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90,
}
WEAK_NUMBER_WORDS = {"do", "saath", "che", "tin", "aat", "one"}
HUNDRED_WORDS = {"sau", "सौ", "ನೂರು", "hundred"}
THOUSAND_WORDS = {"hazaar", "hazar", "hajar", "hazzar", "हजार", "thousand", "ಸಾವಿರ"}
THOUSAND_STEMS = ("ಸಾವಿರ",)
# Kannada fuses "N hundred" into one word.
KANNADA_HUNDREDS = {
    "ಇನ್ನೂರು": 200, "ಮುನ್ನೂರು": 300, "ನಾನೂರು": 400, "ನಾನ್ನೂರು": 400, "ಐನೂರು": 500,
    "ಆರುನೂರು": 600, "ಆರ್ನೂರು": 600, "ಏಳುನೂರು": 700, "ಎಳ್ನೂರು": 700, "ಎಂಟುನೂರು": 800,
    "ಎಂಟ್ನೂರು": 800, "ಒಂಬೈನೂರು": 900, "ಒಂಬತ್ತುನೂರು": 900,
}

MONEY = Lexicon([
    "rupaye", "rupaya", "rupay", "rupye", "rupiye", "rupiya", "rupees", "rupee", "rs", "inr",
    "₹", "rupaiya", "rupya", "रुपये", "रुपए", "रुपया", "रुपयों", "रूपये", "रूपए", "रु",
    "ರೂಪಾಯಿ*", "ರುಪಾಯಿ*", "ರೂ", "ರೂಪಾಯ*",
])
HOURS = Lexicon([
    "ghante", "ghanta", "ghanton", "ghantey", "hours", "hour", "hrs", "hr", "घंटे", "घंटा",
    "घंटों", "ಗಂಟೆ*", "ತಾಸು*",
])
UNIT_WORDS = {
    "day": Lexicon([
        "roz", "roj", "rozana", "rojana", "din", "daily", "day", "dihadi", "dihari", "pratidin",
        "रोज", "रोजाना", "दिन", "दिहाडी", "प्रतिदिन", "ದಿನ*", "ದಿನಾ*",
    ]),
    "week": Lexicon([
        "hafta", "hafte", "hafton", "haftey", "week", "weekly", "saptah", "हफ्ता", "हफ्ते",
        "सप्ताह", "ವಾರಕ್ಕೆ*", "ವಾರ", "ವಾರದ*",
    ]),
    "month": Lexicon([
        "mahina", "mahine", "maheena", "maheene", "month", "monthly", "महीना", "महीने",
        "माह", "ತಿಂಗಳ*",
    ]),
}
WEEKDAY_WORDS = {
    "monday": Lexicon(["somvaar", "somvar", "somwar", "somwaar", "monday", "सोमवार", "ಸೋಮವಾರ*"]),
    "tuesday": Lexicon(["mangalvaar", "mangalvar", "mangalwar", "mangal", "tuesday", "मंगलवार",
                        "ಮಂಗಳವಾರ*"]),
    "wednesday": Lexicon(["budhvaar", "budhvar", "budhwar", "budh", "wednesday", "बुधवार",
                          "ಬುಧವಾರ*"]),
    "thursday": Lexicon(["guruvaar", "guruvar", "guruwar", "brihaspativaar", "veervaar", "thursday",
                         "गुरुवार", "बृहस्पतिवार", "वीरवार", "ಗುರುವಾರ*"]),
    "friday": Lexicon(["shukravaar", "shukravar", "shukrawar", "jumma", "friday", "शुक्रवार",
                       "जुम्मा", "ಶುಕ್ರವಾರ*"]),
    "saturday": Lexicon(["shanivaar", "shanivar", "shaniwar", "shaniwaar", "shani", "saturday",
                         "शनिवार", "ಶನಿವಾರ*"]),
    "sunday": Lexicon(["ravivaar", "ravivar", "raviwar", "itvaar", "itwar", "etwar", "sunday",
                       "रविवार", "इतवार", "ಭಾನುವಾರ*", "ರವಿವಾರ*"]),
}
TOMORROW = Lexicon(["kal", "kall", "tomorrow", "कल", "ನಾಳೆ*"])
TODAY = Lexicon(["aaj", "aj", "today", "आज", "ಇಂದು", "ಇಂದಿನ*", "ಇವತ್ತು*", "ಈವತ್ತು*", "ಇವತ್ತಿನ*"])
FROM_MARKER = Lexicon(["se", "से", "from", "starting", "start", "shuru", "शुरू", "ಶುರು*", "ಆರಂಭ*"])
EVERY = Lexicon(["har", "हर", "every", "each", "ಪ್ರತಿ", "ಪ್ರತೀ", "prati", "प्रति"])
PER = Lexicon(["per", "prati", "प्रति", "a", "ka", "ke", "ki", "का", "के", "की"])
PAY_WORDS = Lexicon([
    "payment", "pay", "paid", "paisa", "paise", "pagaar", "pagar", "tankhwah", "tankha", "salary",
    "hisaab", "hisab", "bhugtan", "wage", "wages", "majduri", "mazduri", "पेमेंट", "भुगतान",
    "पैसा", "पैसे", "पगार", "तनख्वाह", "सैलरी", "हिसाब", "मजदूरी", "ಸಂಬಳ*", "ಪಗಾರ*",
    "ಕೂಲಿ*", "ಹಣ*", "ದುಡ್ಡು*", "ಪೇಮೆಂಟ್*",
])
FOOD = Lexicon([
    "khana", "khaana", "khane", "khaane", "bhojan", "nashta", "food", "meal", "meals", "lunch",
    "roti", "खाना", "खाने", "भोजन", "नाश्ता", "ಊಟ*", "ತಿಂಡಿ*",
])
FOOD_POSITIVE = Lexicon([
    "milega", "milegi", "milenge", "milta", "milti", "denge", "dunga", "doonga", "dege",
    "dega", "diya", "included", "include", "shaamil", "shamil", "provided", "given", "free",
    "मिलेगा", "मिलेगी", "मिलेंगे", "देंगे", "दूंगा", "देगा", "शामिल", "ಕೊಡ್ತ*", "ಕೊಡುತ್ತ*",
    "ಕೊಡ್ತೀ*", "ಸಿಗುತ್ತ*", "ಸಿಗ್ತ*", "ಇದೆ", "ಕೊಡ್ತಾರೆ", "ಕೊಡಲಾಗುತ್ತ*", "ಸೇರಿದೆ*",
])
LATE_WORDS = Lexicon([
    "late", "let", "der", "deri", "dair", "देर", "देरी", "लेट", "penalty", "jurmana", "fine",
    "जुर्माना", "ತಡ*", "ದಂಡ*", "extra", "zyada", "jyada", "ज्यादा", "एक्स्ट्रा", "ಹೆಚ್ಚು*",
])
ZERO_WORDS = Lexicon([
    "kuch", "koi", "nothing", "none", "zero", "nil", "कुछ", "कोई", "ಏನೂ", "ಏನಿಲ್ಲ*", "ಯಾವುದೇ",
])

# Yes / no (contract: any no-word wins).
YES = Lexicon([
    "haan", "han", "ha", "haa", "haanji", "hanji", "ji", "jee", "manzoor", "manjoor", "theek",
    "thik", "sahi", "bilkul", "accha", "acha", "achha", "ok", "okay", "yes", "yeah", "yep", "sure",
    "agreed", "agree", "correct", "right", "done", "हां", "हा", "जी", "हांजी", "मंजूर", "ठीक", "सही",
    "बिल्कुल", "बिलकुल", "अच्छा", "ओके", "ಹೌದು", "ಹೂ", "ಹೂಂ", "ಸರಿ*", "ಓಕೆ", "ಒಪ್ಪಿಗೆ*",
    "ಒಪ್ಪುತ್ತೇನೆ*", "ಒಪ್ಪಿದ್ದೇನೆ*", "houdu", "howdu", "hoodu", "hudu", "sari", "saari",
])
NO = Lexicon([
    "nahi", "nahin", "nahee", "nai", "na", "naa", "galat", "mat", "no", "nope", "not", "wrong",
    "incorrect", "disagree", "नहीं", "ना", "मत", "गलत", "ಇಲ್ಲ", "ಇಲ್ಲಾ", "ಇಲ್ಲಪ್ಪ", "ಬೇಡ*",
    "ತಪ್ಪು*", "illa", "illaa", "beda", "thappu", "tappu",
])
_KANNADA_NEG_SUFFIX = ("ಲ್ಲ", "ಲ್ಲಾ")  # ಕೊಡಲ್ಲ, ಒಪ್ಪಲ್ಲ, ಕೊಡೋದಿಲ್ಲ = "won't / don't"
_KANNADA_FROM_SUFFIX = ("ದಿಂದ", "ಇಂದ", "ನಿಂದ")


def is_no_token(tok: str) -> bool:
    if tok in NO:
        return True
    # Kannada negative verb forms end in -ಲ್ಲ (but ಎಲ್ಲ "all" is not a no).
    return len(tok) > 3 and tok.endswith(_KANNADA_NEG_SUFFIX) and not tok.startswith("ಎಲ್ಲ")


def has_no(tokens: list[str]) -> bool:
    return any(is_no_token(t) for t in tokens)


def has_yes(tokens: list[str]) -> bool:
    return any(t in YES for t in tokens)


# --------------------------------------------------------------------------- numbers

@dataclass
class NumSpan:
    value: int
    start: int  # token index, inclusive
    end: int  # token index, exclusive
    tag: Optional[str] = None  # "hours" | "late" once claimed


def _number_value(tok: str) -> Optional[float]:
    if tok.isdigit():
        return float(int(tok)) if len(tok) <= 9 else None
    if tok in NUMBER_WORDS:
        return NUMBER_WORDS[tok]
    if tok in KANNADA_HUNDREDS:
        return float(KANNADA_HUNDREDS[tok])
    return None


def _is_multiplier(tok: str) -> Optional[int]:
    if tok in HUNDRED_WORDS:
        return 100
    if tok in THOUSAND_WORDS or tok.startswith(THOUSAND_STEMS):
        return 1000
    return None


def find_numbers(tokens: list[str]) -> list[NumSpan]:
    """Group number tokens into values: 'aath sau' -> 800, 'ek hazaar' -> 1000, 'dedh sau' -> 150."""
    spans: list[NumSpan] = []
    i, n = 0, len(tokens)
    while i < n:
        tok = tokens[i]
        if _number_value(tok) is None and _is_multiplier(tok) is None:
            i += 1
            continue
        start, total, current = i, 0.0, 0.0
        while i < n:
            tok = tokens[i]
            mult = _is_multiplier(tok)
            val = _number_value(tok)
            if mult:
                if mult == 1000:
                    total += (current or 1) * 1000
                    current = 0
                else:
                    current = (current or 1) * 100
            elif val is not None:
                if i > start and (tok.isdigit() or tokens[i - 1].isdigit()):
                    break  # digits only combine with a following multiplier ("8 sau")
                if current and val >= current and not (current >= 100 and val < 100):
                    break  # "do teen" -> two numbers; "aath sau pachaas" -> 850
                current += val
            else:
                break
            i += 1
        value = int(round(total + current))
        if value > 0:
            spans.append(NumSpan(value, start, i))
    return [s for s in spans if not _is_weak_alone(s, tokens)]


def _is_weak_alone(span: NumSpan, tokens: list[str]) -> bool:
    if span.end - span.start != 1 or tokens[span.start] not in WEAK_NUMBER_WORDS:
        return False
    neighbours = tokens[max(0, span.start - 1):span.start] + tokens[span.end:span.end + 1]
    return not any(t in MONEY or t in HOURS or _unit_of(t) for t in neighbours)


# --------------------------------------------------------------------------- field finders

def _unit_of(tok: str) -> Optional[str]:
    for unit, lex in UNIT_WORDS.items():
        if tok in lex:
            return unit
    return None


def _weekday_of(tok: str) -> Optional[str]:
    for day, lex in WEEKDAY_WORDS.items():
        if tok in lex:
            return day
    return None


def _tag_spans(tokens: list[str], spans: list[NumSpan]) -> None:
    """Claim numbers that belong to hours or late-penalty phrases, so they're never a rate."""
    for span in spans:
        nxt = tokens[span.end] if span.end < len(tokens) else ""
        prv = tokens[span.start - 1] if span.start > 0 else ""
        if nxt in HOURS or (prv in HOURS and span.value <= 24):
            span.tag = "hours"
    for idx, tok in enumerate(tokens):
        if tok not in LATE_WORDS:
            continue
        free = [s for s in spans if s.tag is None]
        after = [s for s in free if 0 <= s.start - idx <= 4]  # "late hone par 50 ..."
        before = [s for s in free if 0 <= idx - s.end <= 2]  # "50 rupaye extra"
        target = min(after, key=lambda s: s.start - idx) if after else (
            min(before, key=lambda s: idx - s.end) if before else None)
        if target:
            target.tag = "late"


def _near(tokens: list[str], lo: int, hi: int, pred) -> list[tuple[int, str]]:
    lo, hi = max(0, lo), min(len(tokens), hi)
    return [(i, tokens[i]) for i in range(lo, hi) if pred(tokens[i])]


def _find_rate(tokens, spans, loose: bool) -> Optional[NumSpan]:
    free = [s for s in spans if s.tag is None]
    if has_no(tokens):
        free = free[::-1]  # "800 nahi, 900" -> the last number is the one meant
    best, best_score = None, 0
    for s in free:
        if s.value < 10:  # "ಒಂದು ದಿನಕ್ಕೆ" = "one day", never a wage
            continue
        money = _near(tokens, s.start - 2, s.end + 2, lambda t: t in MONEY)
        unit = _near(tokens, s.start - 2, s.end + 2, lambda t: _unit_of(t) is not None)
        score = 2 if money else (1 if unit else 0)
        if score > best_score:
            best, best_score = s, score
    if best:
        return best
    if loose and free:
        return free[0]
    big = [s for s in free if s.value >= 100]
    return big[0] if big else None


_PAY_CONTEXT_NEXT = {"me", "mein", "mai", "में", "ko", "को"}


def _is_pay_context_unit(tokens: list[str], i: int) -> bool:
    """'har hafte', 'hafte me shanivaar ko' — the unit word describes when pay happens."""
    prv = tokens[i - 1] if i > 0 else ""
    nxt = tokens[i + 1:i + 3]
    return (prv in EVERY or (nxt[:1] and nxt[0] in _PAY_CONTEXT_NEXT)
            or any(_weekday_of(t) for t in nxt[:1]))


def _find_unit(tokens, rate_span: Optional[NumSpan], loose: bool) -> Optional[str]:
    if rate_span:
        cands = [c for c in _near(tokens, rate_span.start - 2, rate_span.end + 3, _unit_of)
                 if not _is_pay_context_unit(tokens, c[0])]
        if cands:
            mid = rate_span.start
            _, tok = min(cands, key=lambda c: abs(c[0] - mid))
            return _unit_of(tok)
    for i, tok in enumerate(tokens):
        unit = _unit_of(tok)
        if not unit:
            continue
        if loose:
            return unit
        nxt = tokens[i + 1] if i + 1 < len(tokens) else ""
        prv = tokens[i - 1] if i > 0 else ""
        kannada_per = tok.endswith(("ಕ್ಕೆ", "ಗೆ"))  # ದಿನಕ್ಕೆ, ತಿಂಗಳಿಗೆ = "per day/month"
        if prv in PER or nxt in ("ka", "ke", "ki", "का", "के", "की") or kannada_per:
            if nxt not in HOURS and not (nxt.isdigit() and i + 2 < len(tokens) and tokens[i + 2] in HOURS):
                return unit
    return None


def _rate_unit_index(tokens, spans) -> Optional[int]:
    rate = _find_rate(tokens, spans, loose=False)
    if not rate:
        return None
    cands = [c for c in _near(tokens, rate.start - 2, rate.end + 3, _unit_of)
             if not _is_pay_context_unit(tokens, c[0])]
    return min(cands, key=lambda c: abs(c[0] - rate.start))[0] if cands else None


def _find_pay_schedule(tokens, loose: bool, spans=()) -> Optional[str]:
    for i, tok in enumerate(tokens):
        day = _weekday_of(tok)
        if not day:
            continue
        prv = tokens[i - 1] if i > 0 else ""
        window = tokens[i + 1:i + 4]
        starts = (any(t in FROM_MARKER for t in tokens[i + 1:i + 2]) or prv in ("from", "starting")
                  or tok.endswith(_KANNADA_FROM_SUFFIX))
        every_week = _unit_of(prv) == "week"  # "har hafte shanivaar ko"
        if prv in EVERY or every_week or any(t in PAY_WORDS for t in window) or (loose and not starts):
            return f"weekly_{day}"
    pay_idx = [i for i, t in enumerate(tokens) if t in PAY_WORDS]
    rate_unit_at = None if loose else _rate_unit_index(tokens, list(spans))
    for i, tok in enumerate(tokens):
        unit = _unit_of(tok)
        if unit not in ("day", "month") or i == rate_unit_at:
            continue
        near_pay = any(abs(i - p) <= 2 for p in pay_idx)
        every = i > 0 and tokens[i - 1] in EVERY
        if loose or near_pay or (every and pay_idx):
            return "daily" if unit == "day" else "monthly"
    return None


def _find_start(tokens, loose: bool) -> Optional[str]:
    for tok in tokens:
        if tok in TOMORROW:
            return "tomorrow"
        if tok in TODAY:
            return "today"
    for i, tok in enumerate(tokens):
        day = _weekday_of(tok)
        if not day:
            continue
        prv = tokens[i - 1] if i > 0 else ""
        nxt = tokens[i + 1] if i + 1 < len(tokens) else ""
        if loose or nxt in FROM_MARKER or prv in ("from", "starting") or tok.endswith(_KANNADA_FROM_SUFFIX):
            return day
    return None


_RANGE_WORDS = {"se", "से", "to", "tak", "तक", "ರಿಂದ", "ಇಂದ"}


def _find_hours(tokens, spans, loose: bool) -> Optional[int]:
    for s in spans:
        if s.tag == "hours" and 1 <= s.value <= 24:
            # "8 se 10 ghante" is a range, not a number of hours
            if s.start >= 2 and tokens[s.start - 1] in _RANGE_WORDS and _number_value(tokens[s.start - 2]) is not None:
                return None
            return s.value
    if loose:
        cands = [s for s in spans if s.tag != "late"]
        if has_no(tokens):
            cands = cands[-1:]
        if len(cands) == 1 and 1 <= cands[0].value <= 24:
            return cands[0].value
    return None


def _find_food(tokens, loose: bool) -> Optional[bool]:
    mentions_food = any(t in FOOD for t in tokens)
    if not mentions_food and not loose:
        return None
    if has_no(tokens):
        return False
    if any(t in FOOD_POSITIVE for t in tokens) or has_yes(tokens):
        return True
    return None  # "khana khud lana hoga" etc. — not a clear yes; ask again


def _find_late(tokens, spans, loose: bool) -> Optional[int]:
    for s in spans:
        if s.tag == "late":
            return s.value
    if loose:
        cands = [s for s in spans if s.tag != "hours"]
        if cands:
            return (cands[-1] if has_no(tokens) else cands[0]).value
        if has_no(tokens) or any(t in ZERO_WORDS for t in tokens):
            return 0
        return None
    # initial/correction: "late ka koi jurmana nahi" -> 0
    if any(t in LATE_WORDS for t in tokens) and (has_no(tokens) or any(t in ZERO_WORDS for t in tokens)):
        return 0
    return None


def parse_terms(text: str, expected_field: Optional[str] = None) -> dict:
    """Return only the fields actually heard, as {field: value}."""
    tokens = normalize(text)
    if not tokens:
        return {}
    spans = find_numbers(tokens)
    _tag_spans(tokens, spans)

    fields = [expected_field] if expected_field in TERM_FIELDS else list(TERM_FIELDS)
    loose = expected_field in TERM_FIELDS  # answering one question: bare "8" / "haan" count
    heard: dict = {}
    rate_span = _find_rate(tokens, spans, loose) if ("rate" in fields or "unit" in fields) else None

    for field in fields:
        if field == "rate":
            value = rate_span.value if rate_span else None
        elif field == "unit":
            value = _find_unit(tokens, rate_span, loose)
        elif field == "pay_schedule":
            value = _find_pay_schedule(tokens, loose, spans)
        elif field == "work_hours":
            value = _find_hours(tokens, spans, loose)
        elif field == "food_included":
            value = _find_food(tokens, loose)
        elif field == "late_penalty_per_day":
            value = _find_late(tokens, spans, loose)
        else:  # start_date
            value = _find_start(tokens, loose)
        if value is not None:
            heard[field] = value
    return _valid_only(heard)


def _valid_only(heard: dict) -> dict:
    """Drop anything Terms would reject (e.g. rate 0, hours 30)."""
    ok = {}
    for field, value in heard.items():
        try:
            Terms(**{field: value})
        except ValueError:
            continue
        ok[field] = value
    return ok


def merge_terms(current: Terms, heard: dict, mode: str) -> Terms:
    """initial/answer fill only empty fields; correction overwrites."""
    data = current.model_dump()
    for field, value in heard.items():
        if value is None or field not in data:
            continue
        if mode == "correction" or data[field] is None:
            data[field] = value
    return Terms(**data)


class RuleExtractor:
    name = "rules"

    def extract(self, transcript: str, lang: str, mode: str,
                expected_field: Optional[str], terms: Terms) -> Terms:
        heard = parse_terms(transcript, expected_field)
        return merge_terms(terms, heard, mode)


assert set(WEEKDAY_WORDS) == set(WEEKDAYS)
