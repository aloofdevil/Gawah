"""Every scenario: extraction from a free sentence, the question loop, and a full deal
over the API — consent, terms, readback, correction, seal, verify."""

import pytest
from fastapi.testclient import TestClient

from app import gaps, i18n, scenarios, store, templates
from app.extract.rules import parse_scenario
from app.models import Deal

# What each scenario's example sentence (scenarios.<id>.example, every language) states.
EXAMPLE_TERMS = {
    "wage": {"rate": 800, "unit": "day", "pay_schedule": "weekly_saturday", "start_date": "tomorrow"},
    "farm": {"price_per_quintal": 2200, "quantity_quintals": 40, "transport_by": "buyer",
             "delivery_date": "tomorrow"},
    "domestic": {"monthly_salary": 9000, "work_hours": 6, "weekly_off": "sunday", "start_date": "monday"},
    "transport": {"fare": 3000, "advance": 500, "loading_included": True, "delivery_date": "tomorrow"},
    "clinic": {"tablets_per_dose": 2, "doses_per_day": 3, "with_food": "after_food", "course_days": 5},
    "hotel": {"room_rate_per_night": 1500, "nights": 3, "guests": 2, "breakfast_included": True},
    "shop": {"price": 12000, "advance": 2000, "delivery_date": "friday", "warranty_months": 12},
    "tuition": {"monthly_fee": 1500, "classes_per_week": 3, "class_hours": 1, "start_date": "monday"},
    "factory": {"rate": 600, "unit": "day", "work_hours": 9, "overtime_rate_per_hour": 80,
                "pay_schedule": "weekly_saturday"},
    "injury": {"treatment_paid": True, "paid_rest_days": 10, "compensation": 5000},
}

# A complete, valid set of terms per scenario.
FULL = {
    "wage": {"rate": 800, "unit": "day", "pay_schedule": "weekly_saturday", "work_hours": 8,
             "food_included": True, "late_penalty_per_day": 50, "start_date": "tomorrow"},
    "farm": {"price_per_quintal": 2200, "quantity_quintals": 40, "transport_by": "buyer",
             "payment_within_days": 7, "delivery_date": "tomorrow"},
    "domestic": {"monthly_salary": 9000, "work_hours": 6, "weekly_off": "sunday", "paid_leave_days": 2,
                 "pay_day": 5, "start_date": "monday"},
    "transport": {"fare": 3000, "advance": 500, "loading_included": True, "waiting_charge_per_hour": 100,
                  "delivery_date": "tomorrow"},
    "clinic": {"doses_per_day": 3, "tablets_per_dose": 2, "with_food": "after_food", "course_days": 5,
               "follow_up_after_days": 7},
    "hotel": {"room_rate_per_night": 1500, "nights": 3, "guests": 2, "breakfast_included": True,
              "advance": 1000, "check_in": "friday"},
    "shop": {"price": 12000, "quantity": 1, "advance": 2000, "delivery_date": "friday", "warranty_months": 12},
    "tuition": {"monthly_fee": 1500, "classes_per_week": 3, "class_hours": 1, "pay_day": 5,
                "start_date": "monday"},
    "factory": {"rate": 600, "unit": "day", "work_hours": 9, "overtime_rate_per_hour": 80,
                "safety_gear": True, "pay_schedule": "weekly_saturday", "start_date": "monday"},
    "injury": {"treatment_paid": True, "paid_rest_days": 10, "compensation": 5000},
}


def make_deal(sid: str, lang_a: str = "hi", lang_b: str = "kn", **terms) -> Deal:
    role_a, role_b = scenarios.get(sid).roles
    return Deal.model_validate({
        "id": "d_8f2a1c3b", "deal_type": sid,
        "parties": {"a": {"name": "Asha", "lang": lang_a, "role": role_a},
                    "b": {"name": "Ravi", "lang": lang_b, "role": role_b}},
        "terms": terms,
    })


def test_every_scenario_has_terms_for_every_field():
    for sid, sc in scenarios.SCENARIOS.items():
        assert set(FULL[sid]) == set(sc.fields), sid
        assert set(EXAMPLE_TERMS[sid]) <= set(sc.fields), sid


# --------------------------------------------------------------------------- extraction

@pytest.mark.parametrize("lang", i18n.CODES)
@pytest.mark.parametrize("sid", list(scenarios.SCENARIOS))
def test_example_sentence_is_understood(sid, lang):
    """The example each Setup screen shows must, said as-is, give exactly its terms."""
    text = i18n.text(lang, "scenarios", sid, "example")
    assert parse_scenario(text, scenarios.get(sid), None, lang) == EXAMPLE_TERMS[sid], text


@pytest.mark.parametrize("sid,text,expected", [
    # different word order and phrasing from the examples
    ("hotel", "3 nights for 2 people at 1800 rupees per night, no breakfast, check in on Friday",
     {"nights": 3, "guests": 2, "room_rate_per_night": 1800, "breakfast_included": False, "check_in": "friday"}),
    ("hotel", "teen raat, do log, 1200 rupaye, nashta nahi, advance 500",
     {"nights": 3, "guests": 2, "room_rate_per_night": 1200, "breakfast_included": False, "advance": 500}),
    ("transport", "3500 ka bhada, advance kuch nahi, loading shamil nahi, kal",
     {"fare": 3500, "advance": 0, "loading_included": False, "delivery_date": "tomorrow"}),
    ("farm", "seller pays transport, 25 quintals at 2400 rupees, money within 15 days",
     {"transport_by": "seller", "quantity_quintals": 25, "price_per_quintal": 2400, "payment_within_days": 15}),
    ("domestic", "Rs 7000 monthly, 4 hours daily, no weekly off, salary on the 1st",
     {"monthly_salary": 7000, "work_hours": 4, "weekly_off": "none", "pay_day": 1}),
    ("domestic", "8000 रुपये महीना, मंगलवार छुट्टी, महीने में 2 छुट्टियां, कल से",
     {"monthly_salary": 8000, "weekly_off": "tuesday", "paid_leave_days": 2, "start_date": "tomorrow"}),
    ("clinic", "one tablet twice a day before food for 7 days, come back after 10 days",
     {"tablets_per_dose": 1, "with_food": "before_food", "course_days": 7}),
    ("clinic", "दिन में 2 बार, हर बार 1 गोली, खाने से पहले, 10 दिन, 15 दिन बाद जांच",
     {"doses_per_day": 2, "tablets_per_dose": 1, "with_food": "before_food", "course_days": 10,
      "follow_up_after_days": 15}),
    ("shop", "5 pieces, total 2500 rupees, 1 year... no, 12 months warranty, delivery tomorrow",
     {"quantity": 5, "price": 2500, "warranty_months": 12, "delivery_date": "tomorrow"}),
    ("factory", "700 rupaye roz, 8 ghante, overtime 100 rupaye ghanta, safety gear milega, kal se",
     {"rate": 700, "unit": "day", "work_hours": 8, "overtime_rate_per_hour": 100, "safety_gear": True,
      "start_date": "tomorrow"}),
    ("injury", "treatment the employer will not pay, 5 days rest paid, no compensation",
     {"treatment_paid": False, "paid_rest_days": 5, "compensation": 0}),
    ("tuition", "1200 a month, 5 classes a week, 2 hours each, fee by the 10th",
     {"monthly_fee": 1200, "classes_per_week": 5, "class_hours": 2, "pay_day": 10}),
])
def test_realistic_phrasings(sid, text, expected):
    heard = parse_scenario(text, scenarios.get(sid), None, "en")
    assert {k: heard.get(k) for k in expected} == expected, heard


@pytest.mark.parametrize("sid,text", [
    ("hotel", "we will see about the room"),
    ("clinic", "take the medicine properly"),
    ("farm", "the rate will be decided at the mandi"),
    ("transport", "call me before you come"),
])
def test_nothing_is_guessed(sid, text):
    assert parse_scenario(text, scenarios.get(sid), None, "en") == {}


@pytest.mark.parametrize("sid,field,text,value", [
    ("hotel", "nights", "teen", 3),
    ("hotel", "nights", "do", 2),  # "do" alone answers "how many?"
    ("hotel", "breakfast_included", "nahi", False),
    ("farm", "payment_within_days", "0", 0),
    ("farm", "payment_within_days", "delivery par hi", None),
    ("farm", "transport_by", "kharidar", "buyer"),
    ("domestic", "weekly_off", "itvaar", "sunday"),
    ("domestic", "weekly_off", "koi nahi", "none"),
    ("domestic", "pay_day", "7 tarikh", 7),
    ("clinic", "with_food", "khane ke baad", "after_food"),
    ("clinic", "with_food", "pehle ya baad", None),  # both: ask again
    ("transport", "advance", "kuch nahi", 0),
    ("shop", "warranty_months", "nahi, 6", 6),
    ("tuition", "class_hours", "dedh", None),  # 1.5 hours is not a whole number: asked again
])
def test_answers_to_one_question(sid, field, text, value):
    assert parse_scenario(text, scenarios.get(sid), [field], "hi").get(field) == value


# --------------------------------------------------------------------------- the question loop

@pytest.mark.parametrize("sid", list(scenarios.SCENARIOS))
def test_questions_walk_every_missing_field_once(sid):
    deal, seen = make_deal(sid), []
    while (q := gaps.next_question(deal)) is not None:
        assert q["field"] not in seen, "a question was asked twice"
        assert q["lang"] == "hi" and q["text"]
        seen.extend(q["fields"])
        for f in q["fields"]:
            setattr(deal.terms, f, FULL[sid][f])
    assert sorted(seen) == sorted(scenarios.get(sid).fields)


@pytest.mark.parametrize("sid", list(scenarios.SCENARIOS))
def test_after_the_example_only_the_rest_is_asked(sid):
    deal = make_deal(sid, **EXAMPLE_TERMS[sid])
    asked = []
    while (q := gaps.next_question(deal)) is not None:
        asked.extend(q["fields"])
        for f in q["fields"]:
            setattr(deal.terms, f, FULL[sid][f])
    assert set(asked) == set(scenarios.get(sid).fields) - set(EXAMPLE_TERMS[sid])
    assert len(asked) <= 3  # the example states most of the deal: at most three follow-ups


def test_question_carries_buttons_for_fixed_answers():
    q = gaps.next_question(make_deal("hotel", "ta", "en", room_rate_per_night=1500, nights=2, guests=2))
    assert q["field"] == "breakfast_included" and q["kind"] == "bool"
    assert [o["value"] for o in q["options"]] == [True, False]
    assert q["options"][0]["label"] == i18n.text("ta", "values", "yes")


# --------------------------------------------------------------------------- over the API

@pytest.fixture
def client(tmp_path):
    store.reset(tmp_path / "scenarios.db")
    from app.main import app
    return TestClient(app)


def _answer_for(q: dict, sid: str) -> str:
    """What a person would say: a button's label for fixed answers, else the number."""
    if q["options"] and q["kind"] != "money" and q["kind"] != "count":
        want = FULL[sid][q["field"]]
        return next(o["label"] for o in q["options"] if o["value"] == want)
    value = FULL[sid][q["field"]]
    if q["fields"] == ["rate", "unit"]:
        return f"{value} rupaye roz"
    return str(value) if value else "kuch nahi"


@pytest.mark.parametrize("sid", list(scenarios.SCENARIOS))
@pytest.mark.parametrize("lang_a,lang_b", [("hi", "kn"), ("ta", "ur"), ("en", "bn")])
def test_full_deal_over_the_api(client, sid, lang_a, lang_b):
    r = client.post("/api/deals", json={"name_a": "Asha", "lang_a": lang_a, "name_b": "Ravi",
                                        "lang_b": lang_b, "deal_type": sid})
    assert r.status_code == 200, r.text
    deal = r.json()
    assert deal["deal_type"] == sid
    assert (deal["parties"]["a"]["role"], deal["parties"]["b"]["role"]) == scenarios.get(sid).roles
    did = deal["id"]
    for party, lang in (("a", lang_a), ("b", lang_b)):
        r = client.post(f"/api/deals/{did}/consent", json={"party": party,
                                                           "transcript": i18n.text(lang, "values", "yes")})
        assert r.json()["result"] == "yes"

    example = i18n.text(lang_a, "scenarios", sid, "example")
    r = client.post(f"/api/deals/{did}/utterance",
                    json={"party": "a", "transcript": example, "mode": "initial", "expected_field": None})
    body, turns = r.json(), 0
    while body["next_question"]:
        q = body["next_question"]
        assert q["lang"] == lang_a
        r = client.post(f"/api/deals/{did}/utterance", json={
            "party": "a", "transcript": _answer_for(q, sid), "mode": "answer", "expected_field": q["field"]})
        assert r.status_code == 200, r.text
        body, turns = r.json(), turns + 1
        assert turns <= 7, "the question loop does not converge"
    assert body["deal"]["status"] == "confirming"
    assert body["deal"]["terms"] == {**FULL[sid], **EXAMPLE_TERMS[sid]}

    for party, lang in (("a", lang_a), ("b", lang_b)):
        rb = client.get(f"/api/deals/{did}/readback", params={"party": party}).json()
        assert rb["lang"] == lang and "Asha" in rb["text"] and "Ravi" in rb["text"]
    # Ravi objects and corrects one term in his own language's digits-free words; both re-confirm.
    client.post(f"/api/deals/{did}/confirm", json={"party": "a", "transcript": i18n.text(lang_a, "values", "yes")})
    r = client.post(f"/api/deals/{did}/confirm", json={"party": "b", "transcript": i18n.text(lang_b, "values", "no")})
    assert r.json()["result"] == "no"
    for party, lang in (("a", lang_a), ("b", lang_b)):
        r = client.post(f"/api/deals/{did}/confirm", json={"party": party, "transcript": i18n.text(lang, "values", "yes")})
        assert r.json()["result"] == "yes"
    seal = client.post(f"/api/deals/{did}/seal").json()
    receipt = client.get(f"/api/deals/{did}/receipt").json()
    assert receipt["hash"] == seal["hash"]
    assert client.post("/api/verify", json=receipt).json()["valid"] is True
    first = next(iter(receipt["payload"]["terms"]))
    tampered = {**receipt, "payload": {**receipt["payload"], "terms": {**receipt["payload"]["terms"], first: 1}}}
    verdict = client.post("/api/verify", json=tampered).json()
    assert verdict["valid"] is False and verdict["changed_fields"][0]["field"] == first


def test_correction_in_a_new_scenario_resets_both_confirmations(client):
    did = client.post("/api/deals", json={"name_a": "A", "lang_a": "en", "name_b": "B", "lang_b": "hi",
                                          "deal_type": "hotel"}).json()["id"]
    for p in "ab":
        client.post(f"/api/deals/{did}/consent", json={"party": p, "transcript": "yes"})
    client.post(f"/api/deals/{did}/utterance", json={
        "party": "a", "mode": "initial", "expected_field": None,
        "transcript": "1500 rupees a night, 3 nights, 2 guests, breakfast included, 500 advance, check in today"})
    client.post(f"/api/deals/{did}/confirm", json={"party": "a", "transcript": "yes"})
    r = client.post(f"/api/deals/{did}/utterance", json={
        "party": "b", "transcript": "nahi, 2 raat", "mode": "correction", "expected_field": None})
    deal = r.json()["deal"]
    assert deal["terms"]["nights"] == 2 and deal["confirmations"] == {"a": None, "b": None}
    assert deal["terms"]["room_rate_per_night"] == 1500  # nothing else moved


def test_wrong_term_for_the_scenario_is_rejected(client):
    did = client.post("/api/deals", json={"name_a": "A", "lang_a": "en", "name_b": "B", "lang_b": "hi",
                                          "deal_type": "clinic"}).json()["id"]
    for p in "ab":
        client.post(f"/api/deals/{did}/consent", json={"party": p, "transcript": "yes"})
    r = client.post(f"/api/deals/{did}/utterance", json={
        "party": "a", "transcript": "800", "mode": "answer", "expected_field": "rate"})
    assert r.status_code == 400 and "not a term" in r.json()["detail"]


def test_unknown_scenario_is_422(client):
    r = client.post("/api/deals", json={"name_a": "A", "lang_a": "en", "name_b": "B", "lang_b": "hi",
                                        "deal_type": "loan"})
    assert r.status_code == 422 and r.json()["detail"].startswith("deal_type:")


def test_old_clients_still_get_construction(client):
    deal = client.post("/api/deals", json={"name_a": "S", "lang_a": "hi", "name_b": "R", "lang_b": "kn"}).json()
    assert deal["deal_type"] == "wage" and deal["parties"]["a"]["role"] == "employer"


def test_roles_must_match_the_scenario():
    with pytest.raises(ValueError):
        Deal.model_validate({"id": "d_8f2a1c3b", "deal_type": "clinic",
                             "parties": {"a": {"name": "A", "lang": "en", "role": "employer"},
                                         "b": {"name": "B", "lang": "en", "role": "worker"}}})


def test_catalogue_endpoints(client):
    langs = client.get("/api/languages").json()
    assert [l["code"] for l in langs] == list(i18n.CODES)
    assert next(l for l in langs if l["code"] == "ur")["rtl"] is True
    cat = client.get("/api/scenarios", params={"lang": "te"}).json()
    assert [c["id"] for c in cat] == list(scenarios.SCENARIOS)
    hotel = next(c for c in cat if c["id"] == "hotel")
    assert hotel["name"] == i18n.text("te", "scenarios", "hotel", "name")
    assert hotel["roles"]["b"]["label"] == i18n.text("te", "roles", "guest")
    assert [f["id"] for f in hotel["fields"]] == list(scenarios.get("hotel").fields)
    assert client.get("/api/scenarios", params={"lang": "xx"}).status_code == 422


def test_readback_of_generic_scenario_reads_naturally():
    deal = make_deal("hotel", "en", "en", **FULL["hotel"])
    text = templates.summary(deal, "en")
    assert text.startswith("Room booking: agreement between Asha (Hotel staff) and Ravi (Guest).")
    assert "Room rate per night: 1500 rupees." in text and "Breakfast included: Yes." in text
    assert "Check-in: Friday." in text
