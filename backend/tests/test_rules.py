"""Rule extractor + yes/no detection. Sentences from Part 4 of the build plan, plus the
Devanagari / Kannada-script forms real browser STT produces.

Run from backend/:  python -m pytest
"""

import pytest

from app.confirm import detect
from app.extract.rules import RuleExtractor, find_numbers, normalize, parse_terms
from app.models import Terms

FULL_1 = {"rate": 800, "unit": "day", "pay_schedule": "weekly_saturday", "start_date": "tomorrow"}


# --- Part 4 #1-#4: the opening sentence -------------------------------------------------

@pytest.mark.parametrize("text", [
    "Kal se kaam shuru, 800 rupaye roz, har shanivaar payment",          # #1 romanized
    "कल से काम शुरू, 800 रुपये रोज़, हर शनिवार पेमेंट",                     # #1 as hi-IN STT
    "ನಾಳೆಯಿಂದ ಕೆಲಸ, ದಿನಕ್ಕೆ 800 ರೂಪಾಯಿ, ಪ್ರತಿ ಶನಿವಾರ ಸಂಬಳ",                 # #4 Kannada
    "Starting tomorrow, 800 rupees per day, paid every Saturday",        # English
])
def test_opening_sentence(text):
    assert parse_terms(text) == FULL_1


@pytest.mark.parametrize("text, expected", [
    ("aath sau roz milega", {"rate": 800, "unit": "day"}),                # #2
    ("आठ सौ रोज़ मिलेगा", {"rate": 800, "unit": "day"}),
    ("ek hazaar rupaye hafte ka", {"rate": 1000, "unit": "week"}),        # #3
    ("एक हज़ार रुपये हफ्ते का", {"rate": 1000, "unit": "week"}),
    ("ಎಂಟು ನೂರು ರೂಪಾಯಿ ದಿನಕ್ಕೆ", {"rate": 800, "unit": "day"}),
    ("dhai hazaar mahine ka", {"rate": 2500, "unit": "month"}),
    ("₹15,000 per month", {"rate": 15000, "unit": "month"}),
])
def test_rate_and_unit(text, expected):
    assert parse_terms(text) == expected


@pytest.mark.parametrize("text, value", [
    ("aath sau", 800), ("aath sau pachaas", 850), ("ek hazaar paanch sau", 1500),
    ("dedh sau", 150), ("ಎಂಟುನೂರು", 800), ("ಸಾವಿರ", 1000), ("1,200", 1200), ("eight hundred", 800),
])
def test_number_words(text, value):
    assert [s.value for s in find_numbers(normalize(text))] == [value]


def test_digit_never_merges_with_word_number():
    assert [s.value for s in find_numbers(normalize("ek hazaar 8 ghante"))] == [1000, 8]


# --- Part 4 #5-#7: answers to one question (expected_field set) ------------------------

@pytest.mark.parametrize("field, text, value", [
    ("work_hours", "8 ghante", 8),                                       # #5
    ("work_hours", "आठ घंटे", 8),
    ("work_hours", "ಎಂಟು ಗಂಟೆ", 8),
    ("work_hours", "10", 10),
    ("food_included", "haan khana milega", True),                         # #6
    ("food_included", "khana nahi milega", False),
    ("food_included", "ಊಟ ಕೊಡ್ತೀವಿ", True),
    ("food_included", "ಊಟ ಕೊಡಲ್ಲ", False),
    ("food_included", "हाँ", True),
    ("food_included", "nahi", False),
    ("late_penalty_per_day", "50 rupaye extra roz", 50),                  # #7
    ("late_penalty_per_day", "kuch nahi", 0),
    ("late_penalty_per_day", "ಏನೂ ಇಲ್ಲ", 0),
    ("late_penalty_per_day", "कुछ नहीं", 0),
    ("start_date", "kal", "tomorrow"),
    ("start_date", "ಸೋಮವಾರದಿಂದ", "monday"),
    ("start_date", "aaj se", "today"),
    ("pay_schedule", "har shanivaar", "weekly_saturday"),
    ("pay_schedule", "roz", "daily"),
    ("pay_schedule", "har mahine", "monthly"),
    ("unit", "hafte ka", "week"),
    ("rate", "nau sau", 900),
])
def test_answer_to_expected_field(field, text, value):
    assert parse_terms(text, field) == {field: value}


def test_expected_field_parses_only_that_field():
    assert parse_terms("8 ghante, khana milega", "work_hours") == {"work_hours": 8}


@pytest.mark.parametrize("field, text", [
    ("work_hours", "pata nahi"), ("rate", "hmm"), ("start_date", "jaldi"), ("work_hours", "30 ghante"),
])
def test_unclear_answers_stay_none(field, text):
    assert parse_terms(text, field) == {}


def test_everything_in_one_sentence():
    text = "800 rupaye roz, late hone par 50 rupaye extra, 8 ghante kaam, khana milega, somvaar se"
    assert parse_terms(text) == {
        "rate": 800, "unit": "day", "work_hours": 8, "food_included": True,
        "late_penalty_per_day": 50, "start_date": "monday",
    }


def test_hours_number_is_never_the_rate():
    assert parse_terms("roz 8 ghante kaam") == {"work_hours": 8}


# --- Part 4 #9: correction + merge rules -----------------------------------------------

@pytest.mark.parametrize("text", ["nahi, 900 rupaye", "नहीं, 900 रुपये", "ಇಲ್ಲ, 900 ರೂಪಾಯಿ"])
def test_correction_overwrites_rate(text):
    terms = Terms(**FULL_1)
    out = RuleExtractor().extract(text, "hi", "correction", None, terms)
    assert out.rate == 900 and out.unit == "day" and out.food_included is None


def test_initial_and_answer_only_fill_empty_fields():
    terms = Terms(rate=800)
    out = RuleExtractor().extract("900 rupaye hafte ka", "hi", "initial", None, terms)
    assert out.rate == 800 and out.unit == "week"
    out = RuleExtractor().extract("900", "hi", "answer", "rate", terms)
    assert out.rate == 800


# --- Part 4 #8: yes / no / unclear ------------------------------------------------------

@pytest.mark.parametrize("text, result", [
    ("haan manzoor", "yes"), ("ಹೌದು", "yes"), ("nahi galat hai", "no"), ("haan nahi", "no"),
    ("hmm", "unclear"), ("हाँ जी", "yes"), ("नहीं", "no"), ("ग़लत है", "no"), ("theek hai", "yes"),
    ("ಸರಿ", "yes"), ("ಇಲ್ಲ", "no"), ("ಒಪ್ಪಲ್ಲ", "no"), ("ಇಲ್ಲಿ", "unclear"), ("yes", "yes"),
    ("houdu", "yes"), ("illa", "no"), ("", "unclear"), ("hafta", "unclear"), ("sahi nahi hai", "no"),
])
def test_detect(text, result):
    assert detect(text) == result
