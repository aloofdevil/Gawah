"""Deal API end to end (Part 4 'full run', keyless). Uses its own tiny app so it does not
depend on main.py; the store points at a temp SQLite file."""

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import store
from app.routes_deal import router


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "test.db"))
    store.reset()
    app = FastAPI()
    app.include_router(router)
    yield TestClient(app)
    store.reset()


def _new(client, lang_a="hi", lang_b="kn"):
    r = client.post("/api/deals", json={"name_a": "Suresh", "lang_a": lang_a,
                                        "name_b": "Raju", "lang_b": lang_b})
    assert r.status_code == 200, r.text
    return r.json()["id"]


def _consent_both(client, deal_id):
    for party, text in [("a", "haan"), ("b", "ಹೌದು")]:
        r = client.post(f"/api/deals/{deal_id}/consent", json={"party": party, "transcript": text})
        assert r.json()["result"] == "yes"


def _say(client, deal_id, text, mode="answer", field=None, party="a"):
    r = client.post(f"/api/deals/{deal_id}/utterance",
                    json={"party": party, "transcript": text, "mode": mode, "expected_field": field})
    assert r.status_code == 200, r.text
    return r.json()


def test_create_and_get(client):
    deal_id = _new(client)
    deal = client.get(f"/api/deals/{deal_id}").json()
    assert deal["status"] == "drafting" and deal["deal_type"] == "wage"
    assert deal["parties"]["a"] == {"name": "Suresh", "lang": "hi", "role": "employer"}
    assert all(v is None for v in deal["terms"].values())


@pytest.mark.parametrize("path", ["/api/deals/d_00000000", "/api/deals/../../etc", "/api/deals/x'--"])
def test_missing_deal_is_404(client, path):
    r = client.get(path)
    assert r.status_code == 404  # "../" is collapsed before routing -> framework 404
    if ".." not in path:
        assert r.json() == {"detail": "deal not found"}


def test_bad_create_is_rejected(client):
    for name_a, lang_a in [(" ", "hi"), ("S", "xx"), ("S" * 41, "hi")]:
        body = {"name_a": name_a, "lang_a": lang_a, "name_b": "R", "lang_b": "kn"}
        assert client.post("/api/deals", json=body).status_code == 422


def test_full_flow_with_correction(client):
    deal_id = _new(client)

    # terms before consent are refused
    r = client.post(f"/api/deals/{deal_id}/utterance",
                    json={"party": "a", "transcript": "800 roz", "mode": "initial", "expected_field": None})
    assert r.status_code == 409

    _consent_both(client, deal_id)
    out = _say(client, deal_id, "Kal se kaam shuru, 800 rupaye roz, har shanivaar payment", mode="initial")
    assert out["deal"]["terms"]["rate"] == 800
    assert out["next_question"]["field"] == "work_hours" and out["next_question"]["lang"] == "hi"

    # readback/confirm not allowed while drafting
    assert client.get(f"/api/deals/{deal_id}/readback?party=a").status_code == 409

    # an unclear answer re-asks the same question
    assert _say(client, deal_id, "pata nahi", field="work_hours")["next_question"]["field"] == "work_hours"
    assert _say(client, deal_id, "8 ghante", field="work_hours")["next_question"]["field"] == "food_included"
    out = _say(client, deal_id, "haan khana milega", field="food_included")
    assert out["next_question"]["field"] == "late_penalty_per_day"
    out = _say(client, deal_id, "50 rupaye extra roz", field="late_penalty_per_day")
    assert out["next_question"] is None and out["deal"]["status"] == "confirming"

    rb_a = client.get(f"/api/deals/{deal_id}/readback?party=a").json()
    rb_b = client.get(f"/api/deals/{deal_id}/readback?party=b").json()
    assert rb_a["lang"] == "hi" and "800 रुपये" in rb_a["text"]
    assert rb_b["lang"] == "kn" and "800 ರೂಪಾಯಿ" in rb_b["text"]

    r = client.post(f"/api/deals/{deal_id}/confirm", json={"party": "a", "transcript": "haan manzoor"}).json()
    assert r["result"] == "yes" and r["deal"]["confirmations"]["a"] is True
    r = client.post(f"/api/deals/{deal_id}/confirm", json={"party": "b", "transcript": "ಇಲ್ಲ"}).json()
    assert r["result"] == "no" and r["deal"]["confirmations"]["b"] is False

    # correction: overwrites + resets both confirmations
    out = _say(client, deal_id, "nahi, 900 rupaye", mode="correction")
    assert out["deal"]["terms"]["rate"] == 900
    assert out["deal"]["confirmations"] == {"a": None, "b": None}
    assert out["next_question"] is None and out["deal"]["status"] == "confirming"

    r = client.post(f"/api/deals/{deal_id}/confirm", json={"party": "a", "transcript": "hmm"}).json()
    assert r["result"] == "unclear" and r["deal"]["confirmations"]["a"] is None
    for party, text in [("a", "haan"), ("b", "ಹೌದು")]:
        r = client.post(f"/api/deals/{deal_id}/confirm", json={"party": party, "transcript": text})
        assert r.json()["result"] == "yes"

    deal = client.get(f"/api/deals/{deal_id}").json()
    assert deal["confirmations"] == {"a": True, "b": True}
    modes = [t["mode"] for t in deal["transcripts"]]
    assert modes.count("correction") == 1 and modes[0] == "answer"  # consent recorded first


def test_correction_from_party_b_in_kannada(client):
    deal_id = _new(client)
    _consent_both(client, deal_id)
    _say(client, deal_id, "800 rupaye roz, har shanivaar, 8 ghante, khana milega, late ka kuch nahi, kal se", mode="initial")
    out = _say(client, deal_id, "ಇಲ್ಲ, 900 ರೂಪಾಯಿ", mode="correction", party="b")
    assert out["deal"]["terms"]["rate"] == 900
    assert out["deal"]["transcripts"][-1]["lang"] == "kn"


def test_only_party_a_states_terms(client):
    deal_id = _new(client)
    _consent_both(client, deal_id)
    r = client.post(f"/api/deals/{deal_id}/utterance",
                    json={"party": "b", "transcript": "800", "mode": "initial", "expected_field": None})
    assert r.status_code == 400


def test_consent_no_stops_the_deal(client):
    deal_id = _new(client)
    r = client.post(f"/api/deals/{deal_id}/consent", json={"party": "b", "transcript": "nahi"}).json()
    assert r["result"] == "no" and r["deal"]["consent"]["b"] is False
    r = client.post(f"/api/deals/{deal_id}/utterance",
                    json={"party": "a", "transcript": "800 roz", "mode": "initial", "expected_field": None})
    assert r.status_code == 409 and "consent" in r.json()["detail"]


def test_sealed_deal_is_read_only(client):
    deal_id = _new(client)

    def seal(deal):  # what P3's /seal does
        deal.status = "sealed"
    store.update_deal(deal_id, seal)
    for path, body in [
        ("consent", {"party": "a", "transcript": "haan"}),
        ("confirm", {"party": "a", "transcript": "haan"}),
        ("utterance", {"party": "a", "transcript": "900", "mode": "correction", "expected_field": None}),
    ]:
        r = client.post(f"/api/deals/{deal_id}/{path}", json=body)
        assert r.status_code == 409 and "sealed" in r.json()["detail"]
    assert client.get(f"/api/deals/{deal_id}/readback?party=b").status_code == 200


def test_oversized_transcript_rejected(client):
    deal_id = _new(client)
    _consent_both(client, deal_id)
    r = client.post(f"/api/deals/{deal_id}/utterance",
                    json={"party": "a", "transcript": "x" * 2001, "mode": "initial", "expected_field": None})
    assert r.status_code == 422


def test_concurrent_updates_are_not_lost(client):
    from concurrent.futures import ThreadPoolExecutor

    deal_id = _new(client)

    def add(i):
        store.update_deal(deal_id, lambda d: d.audio_hashes.append(f"{i:064x}"))

    with ThreadPoolExecutor(max_workers=8) as pool:
        list(pool.map(add, range(20)))
    assert len(store.get_deal(deal_id).audio_hashes) == 20


def test_failed_mutation_saves_nothing(client):
    deal_id = _new(client)

    def boom(deal):
        deal.terms.rate = 999
        raise RuntimeError("abort")

    with pytest.raises(RuntimeError):
        store.update_deal(deal_id, boom)
    assert store.get_deal(deal_id).terms.rate is None


def test_answer_cannot_overwrite_filled_field(client):
    deal_id = _new(client)
    _consent_both(client, deal_id)
    _say(client, deal_id, "800 rupaye roz", mode="initial")
    out = _say(client, deal_id, "900 rupaye", field="rate")
    assert out["deal"]["terms"]["rate"] == 800


def test_too_many_utterances(client, monkeypatch):
    import app.routes_deal as rd
    monkeypatch.setattr(rd, "MAX_TRANSCRIPTS", 4)
    deal_id = _new(client)
    _consent_both(client, deal_id)
    _say(client, deal_id, "800", field="rate")
    _say(client, deal_id, "roz", field="unit")
    r = client.post(f"/api/deals/{deal_id}/utterance",
                    json={"party": "a", "transcript": "8", "mode": "answer", "expected_field": "work_hours"})
    assert r.status_code == 409


# --- the LLM path through extract/base.py (P3's get_extractor, faked) --------------------

class _FakeLLM:
    """Stands in for P3's Gemini extractor; `reply` is what the 'model' claims it heard."""

    def __init__(self, reply=None, error=None):
        self.reply, self.error, self.calls = reply or {}, error, 0

    def extract(self, transcript, lang, mode, expected_field, terms):
        self.calls += 1
        if self.error:
            raise self.error
        return terms.model_copy(update=self.reply)


@pytest.fixture()
def fake_llm(monkeypatch):
    import app.extract.llm as llm

    def install(**kwargs):
        fake = _FakeLLM(**kwargs)
        monkeypatch.setattr(llm, "get_extractor", lambda: fake)
        return fake
    return install


def _ready(client):
    deal_id = _new(client)
    _consent_both(client, deal_id)
    return deal_id


def test_llm_result_is_used(client, fake_llm):
    fake = fake_llm(reply={"rate": 750, "unit": "day"})
    out = _say(client, _ready(client), "saadhe saat sau roz", mode="initial")
    assert fake.calls == 1 and out["deal"]["terms"]["rate"] == 750 and out["deal"]["terms"]["unit"] == "day"


def test_llm_cannot_overwrite_a_filled_term_outside_correction(client, fake_llm):
    deal_id = _ready(client)
    _say(client, deal_id, "800 rupaye roz", mode="initial")
    fake_llm(reply={"rate": 5, "work_hours": 8})
    out = _say(client, deal_id, "8 ghante", field="work_hours")
    assert out["deal"]["terms"]["rate"] == 800 and out["deal"]["terms"]["work_hours"] == 8


def test_llm_only_fills_the_expected_field(client, fake_llm):
    deal_id = _ready(client)
    fake_llm(reply={"work_hours": 8, "food_included": True, "start_date": "today"})
    out = _say(client, deal_id, "8 ghante", field="work_hours")
    terms = out["deal"]["terms"]
    assert terms["work_hours"] == 8 and terms["food_included"] is None and terms["start_date"] is None


def test_llm_correction_overwrites_and_resets_confirmations(client, fake_llm):
    deal_id = _ready(client)
    _say(client, deal_id, "800 rupaye roz, har shanivaar, 8 ghante, khana milega, late ka kuch nahi, kal se", mode="initial")
    client.post(f"/api/deals/{deal_id}/confirm", json={"party": "a", "transcript": "haan"})
    fake_llm(reply={"rate": 900})
    out = _say(client, deal_id, "nahi, nau sau", mode="correction", party="b")
    assert out["deal"]["terms"]["rate"] == 900 and out["deal"]["confirmations"] == {"a": None, "b": None}


@pytest.mark.parametrize("error", [RuntimeError("boom"), TimeoutError(), ValueError("bad json")])
def test_llm_failure_falls_back_to_rules(client, fake_llm, error):
    fake = fake_llm(error=error)
    out = _say(client, _ready(client), "Kal se kaam shuru, 800 rupaye roz, har shanivaar payment", mode="initial")
    assert fake.calls == 1
    assert out["deal"]["terms"]["rate"] == 800 and out["deal"]["terms"]["start_date"] == "tomorrow"


def test_get_extractor_crash_falls_back_to_rules(client, monkeypatch):
    import app.extract.llm as llm

    def broken():
        raise RuntimeError("bad key")
    monkeypatch.setattr(llm, "get_extractor", broken)
    out = _say(client, _ready(client), "aath sau roz milega", mode="initial")
    assert out["deal"]["terms"]["rate"] == 800


def test_no_key_means_rules(monkeypatch):
    from app.extract.base import get_extractor
    from app.extract.rules import RuleExtractor
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    assert isinstance(get_extractor(), RuleExtractor)
