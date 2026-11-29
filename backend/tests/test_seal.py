"""P3: seal + verify, trust routes, Sarvam voice, the Gemini extractor and app wiring.

Runs through the real app.main app, keyless, against a temp SQLite file. Sarvam and
Gemini are never called: their HTTP/SDK calls are replaced with fakes.
"""

import copy
import json
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

from app import config, seal, store
from app.extract import base, llm
from app.extract.rules import RuleExtractor
from app.main import app
from app.models import Terms
from app.voice import sarvam

CONTRACT = Path(__file__).resolve().parents[2] / "contract"


def _fixture(name):
    return json.loads((CONTRACT / name).read_text(encoding="utf-8"))


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "test.db"))
    monkeypatch.delenv("SARVAM_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    store.reset()
    config.limiter.reset()
    yield TestClient(app)
    store.reset()


def _confirmed_deal(client) -> str:
    """Part 4 full run through the API, up to both confirmations (keyless)."""
    deal_id = client.post("/api/deals", json={"name_a": "Suresh", "lang_a": "hi",
                                              "name_b": "Raju", "lang_b": "kn"}).json()["id"]
    for party, text in [("a", "haan"), ("b", "ಹೌದು")]:
        client.post(f"/api/deals/{deal_id}/consent", json={"party": party, "transcript": text})
    for text, field, mode in [
        ("Kal se kaam shuru, 800 rupaye roz, har shanivaar payment", None, "initial"),
        ("8 ghante", "work_hours", "answer"),
        ("haan khana milega", "food_included", "answer"),
        ("50 rupaye extra roz", "late_penalty_per_day", "answer"),
    ]:
        r = client.post(f"/api/deals/{deal_id}/utterance",
                        json={"party": "a", "transcript": text, "mode": mode, "expected_field": field})
        assert r.status_code == 200, r.text
    for party, text in [("a", "haan manzoor"), ("b", "ಹೌದು")]:
        assert client.post(f"/api/deals/{deal_id}/confirm",
                           json={"party": party, "transcript": text}).json()["result"] == "yes"
    return deal_id


def _sealed(client):
    deal_id = _confirmed_deal(client)
    assert client.post(f"/api/deals/{deal_id}/seal").status_code == 200
    return deal_id, client.get(f"/api/deals/{deal_id}/receipt").json()


# =========================================================================== seal.py

def test_canonical_matches_contract_fixture():
    rec = _fixture("receipt_valid.json")
    assert seal.digest(rec["payload"]) == rec["hash"]
    assert _fixture("deal_sealed.json")["seal"]["hash"] == rec["hash"]


def test_canonical_form():
    p = _fixture("receipt_valid.json")["payload"]
    text = seal.canonical(p)
    assert text == json.dumps(p, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    assert "ಹೌದು" in text  # ensure_ascii=False: Kannada stays as-is
    assert list(json.loads(text)) == sorted(seal.SEAL_FIELDS)


def test_canonical_ignores_extra_keys():
    p = _fixture("receipt_valid.json")["payload"]
    assert seal.digest({**p, "note": "not sealed"}) == seal.digest(p)


def test_payload_of_fixture_deal_reproduces_receipt():
    from app.models import Deal
    deal = Deal.model_validate(_fixture("deal_sealed.json"))
    assert seal.receipt(deal) == _fixture("receipt_valid.json")
    assert seal.make_seal(deal, deal.seal.sealed_at).hash == deal.seal.hash


def test_every_sealed_field_changes_the_hash():
    p = _fixture("receipt_valid.json")["payload"]
    base_hash = seal.digest(p)
    edits = [
        lambda q: q.__setitem__("id", "d_00000000"),
        lambda q: q["parties"]["b"].__setitem__("name", "Ramesh"),
        lambda q: q["terms"].__setitem__("rate", 650),
        lambda q: q["consent"].__setitem__("b", False),
        lambda q: q["confirmations"].__setitem__("a", None),
        lambda q: q["transcripts"][0].__setitem__("text", "kuch aur"),
        lambda q: q["audio_hashes"].append("0" * 64),
        lambda q: q.__setitem__("sealed_at", "2026-11-28T10:03:01Z"),
    ]
    for edit in edits:
        q = copy.deepcopy(p)
        edit(q)
        assert seal.digest(q) != base_hash


def test_changed_fields_names_terms_bare_and_others_by_path():
    p = _fixture("receipt_valid.json")["payload"]
    q = copy.deepcopy(p)
    q["terms"]["rate"] = 650
    q["parties"]["b"]["name"] = "Ramesh"
    q["transcripts"][1]["text"] = "10 ghante"
    q["audio_hashes"].append("ab" * 32)
    changes = {c["field"]: c for c in seal.changed_fields(q, p)}
    assert changes["rate"] == {"field": "rate", "receipt_value": 650, "original_value": 800}
    assert changes["parties.b.name"]["original_value"] == "Raju"
    assert changes["transcripts[1].text"]["receipt_value"] == "10 ghante"
    assert changes["audio_hashes[0]"] == {"field": "audio_hashes[0]", "receipt_value": "ab" * 32,
                                          "original_value": None}


def test_changed_fields_is_type_strict():
    p = _fixture("receipt_valid.json")["payload"]
    q = copy.deepcopy(p)
    q["terms"]["rate"] = 800.0          # == 800 in Python, but a different sealed value
    q["terms"]["food_included"] = 1     # == True in Python
    assert {c["field"] for c in seal.changed_fields(q, p)} == {"rate", "food_included"}


# =========================================================================== /seal

def test_seal_requires_both_confirmations(client):
    deal_id = client.post("/api/deals", json={"name_a": "S", "lang_a": "hi",
                                              "name_b": "R", "lang_b": "kn"}).json()["id"]
    r = client.post(f"/api/deals/{deal_id}/seal")
    assert r.status_code == 409 and r.json() == {"detail": "both parties must confirm before sealing"}

    deal_id = _confirmed_deal(client)
    client.post(f"/api/deals/{deal_id}/utterance",  # correction resets both confirmations
                json={"party": "b", "transcript": "nahi, 900 rupaye", "mode": "correction", "expected_field": None})
    assert client.post(f"/api/deals/{deal_id}/seal").status_code == 409
    assert client.get(f"/api/deals/{deal_id}/receipt").status_code == 409


def test_seal_after_a_no_is_refused(client):
    deal_id = _confirmed_deal(client)

    def b_said_no(deal):
        deal.confirmations.b = False
    store.update_deal(deal_id, b_said_no)
    assert client.post(f"/api/deals/{deal_id}/seal").status_code == 409


def test_seal_and_receipt(client):
    deal_id = _confirmed_deal(client)
    r = client.post(f"/api/deals/{deal_id}/seal")
    assert r.status_code == 200
    body = r.json()
    assert set(body) == {"hash", "sealed_at"} and len(body["hash"]) == 64
    assert body["sealed_at"].endswith("Z")

    deal = client.get(f"/api/deals/{deal_id}").json()
    assert deal["status"] == "sealed" and deal["seal"] == body

    rec = client.get(f"/api/deals/{deal_id}/receipt").json()
    assert rec["hash"] == body["hash"] and seal.digest(rec["payload"]) == body["hash"]
    assert list(rec["payload"]) == list(seal.SEAL_FIELDS)
    assert rec["payload"]["terms"]["rate"] == 800


def test_seal_twice_returns_the_same_seal(client):
    deal_id = _confirmed_deal(client)
    first = client.post(f"/api/deals/{deal_id}/seal").json()
    assert client.post(f"/api/deals/{deal_id}/seal").json() == first


def test_sealed_deal_is_read_only(client):
    deal_id, _ = _sealed(client)
    for path, body in [
        ("confirm", {"party": "a", "transcript": "nahi"}),
        ("utterance", {"party": "a", "transcript": "900", "mode": "correction", "expected_field": None}),
    ]:
        r = client.post(f"/api/deals/{deal_id}/{path}", json=body)
        assert r.status_code == 409
    r = client.post(f"/api/deals/{deal_id}/audio", files={"file": ("a.webm", b"late", "audio/webm")})
    assert r.status_code == 409


def test_missing_deal_is_404_everywhere(client):
    for method, path in [("post", "seal"), ("get", "receipt")]:
        r = getattr(client, method)(f"/api/deals/d_00000000/{path}")
        assert r.status_code == 404 and r.json() == {"detail": "deal not found"}
    r = client.post("/api/deals/d_00000000/audio", files={"file": ("a.webm", b"x", "audio/webm")})
    assert r.status_code == 404


# =========================================================================== /verify

def test_verify_untouched_receipt(client):
    _, rec = _sealed(client)
    assert client.post("/api/verify", json=rec).json() == {
        "valid": True, "reason": "Seal matches. Nothing was changed.", "changed_fields": []}


def test_verify_tampered_rate_names_the_field(client):
    _, rec = _sealed(client)
    rec["payload"]["terms"]["rate"] = 650
    out = client.post("/api/verify", json=rec).json()
    assert out["valid"] is False
    assert out["changed_fields"] == [{"field": "rate", "receipt_value": 650, "original_value": 800}]
    assert "1 field changed" in out["reason"]


def test_verify_tampered_and_rehashed_is_still_caught(client):
    # The forger recomputes the hash over the edited payload; the DB hash still disagrees.
    _, rec = _sealed(client)
    rec["payload"]["terms"]["rate"] = 900
    rec["hash"] = seal.digest(rec["payload"])
    out = client.post("/api/verify", json=rec).json()
    assert out["valid"] is False and [c["field"] for c in out["changed_fields"]] == ["rate"]


def test_verify_altered_hash_only(client):
    _, rec = _sealed(client)
    real = rec["hash"]
    rec["hash"] = "0" * 64
    out = client.post("/api/verify", json=rec).json()
    assert out["valid"] is False
    assert out["changed_fields"] == [{"field": "hash", "receipt_value": "0" * 64, "original_value": real}]


def test_verify_detects_removed_and_added_fields(client):
    _, rec = _sealed(client)
    del rec["payload"]["terms"]["work_hours"]
    rec["payload"]["terms"]["bonus"] = 100
    rec["payload"]["transcripts"].pop()
    out = client.post("/api/verify", json=rec).json()
    fields = {c["field"] for c in out["changed_fields"]}
    assert out["valid"] is False and {"work_hours", "terms.bonus"} <= fields  # only real terms go bare
    assert any(f.startswith("transcripts[") for f in fields)


def test_verify_detects_edited_database(client):
    deal_id, rec = _sealed(client)

    def edit_db(deal):  # someone edits the SQLite row after sealing
        deal.terms.rate = 650
    store.update_deal(deal_id, edit_db)
    out = client.post("/api/verify", json=rec).json()
    assert out["valid"] is False and "stored deal" in out["reason"]


def test_verify_contract_fixtures(client):
    from app.models import Deal
    store.save_deal(Deal.model_validate(_fixture("deal_sealed.json")))
    assert client.post("/api/verify", json=_fixture("receipt_valid.json")).json()["valid"] is True
    out = client.post("/api/verify", json=_fixture("receipt_tampered.json")).json()
    assert out["valid"] is False
    assert out["changed_fields"] == [{"field": "rate", "receipt_value": 650, "original_value": 800}]


@pytest.mark.parametrize("body", [
    [], "receipt", 42, {}, {"payload": {}}, {"payload": [], "hash": "x"}, {"hash": "x"},
    {"payload": {"id": 5}, "hash": "x"}, {"payload": {"id": "../../etc"}, "hash": "x"},
    {"payload": {"id": "d_00000000"}, "hash": "x"},
])
def test_verify_malformed_or_unknown_is_invalid_not_an_error(client, body):
    r = client.post("/api/verify", json=body)
    assert r.status_code == 200
    assert r.json()["valid"] is False and r.json()["changed_fields"] == []


def test_verify_unsealed_deal(client):
    deal_id = _confirmed_deal(client)
    r = client.post("/api/verify", json={"payload": {"id": deal_id}, "hash": "x"})
    assert r.json()["valid"] is False and "No sealed deal" in r.json()["reason"]


def test_verify_non_json_body_is_flat_422(client):
    r = client.post("/api/verify", content=b"not json", headers={"Content-Type": "application/json"})
    assert r.status_code == 422 and isinstance(r.json()["detail"], str)


# =========================================================================== /audio

def test_audio_upload_hashes_and_is_sealed(client):
    import hashlib
    deal_id = _confirmed_deal(client)
    clip = b"\x1aE\xdf\xa3 fake webm bytes"
    r = client.post(f"/api/deals/{deal_id}/audio", files={"file": ("utterance.webm", clip, "audio/webm")})
    assert r.status_code == 200 and r.json() == {"sha256": hashlib.sha256(clip).hexdigest()}
    client.post(f"/api/deals/{deal_id}/seal")
    rec = client.get(f"/api/deals/{deal_id}/receipt").json()
    assert rec["payload"]["audio_hashes"] == [hashlib.sha256(clip).hexdigest()]


def test_audio_rejects_empty_oversized_and_missing(client, monkeypatch):
    import app.routes_trust as rt
    deal_id = _confirmed_deal(client)
    url = f"/api/deals/{deal_id}/audio"
    assert client.post(url, files={"file": ("a.webm", b"", "audio/webm")}).status_code == 400
    monkeypatch.setattr(rt, "MAX_AUDIO_BYTES", 10)
    assert client.post(url, files={"file": ("a.webm", b"x" * 11, "audio/webm")}).status_code == 413
    r = client.post(url)
    assert r.status_code == 422 and isinstance(r.json()["detail"], str)


def test_audio_count_is_bounded(client, monkeypatch):
    import app.routes_trust as rt
    monkeypatch.setattr(rt, "MAX_AUDIO_HASHES", 2)
    deal_id = _confirmed_deal(client)
    url = f"/api/deals/{deal_id}/audio"
    for i in range(2):
        assert client.post(url, files={"file": ("a.webm", bytes([i + 1]), "audio/webm")}).status_code == 200
    assert client.post(url, files={"file": ("a.webm", b"\x09", "audio/webm")}).status_code == 409


# =========================================================================== config + main

def test_config_keyless_and_with_keys(client, monkeypatch):
    assert client.get("/api/config").json() == {"stt": "browser", "tts": "browser", "extractor": "rules"}
    monkeypatch.setenv("SARVAM_API_KEY", "   ")  # blank in .env == not set
    assert client.get("/api/config").json()["stt"] == "browser"
    monkeypatch.setenv("SARVAM_API_KEY", "sk_test")
    monkeypatch.setenv("GEMINI_API_KEY", "AIza_test")
    assert client.get("/api/config").json() == {"stt": "sarvam", "tts": "sarvam", "extractor": "llm"}
    assert "sk_test" not in client.get("/api/config").text


def test_health(client):
    assert client.get("/api/health").json() == {"ok": True}


def test_422_detail_is_a_string(client):
    r = client.post("/api/deals", json={"name_a": "S", "lang_a": "xx", "name_b": "R", "lang_b": "kn"})
    assert r.status_code == 422 and r.json()["detail"].startswith("lang_a:")


def test_unknown_api_path_is_json_404(client):
    r = client.get("/api/nope")
    assert r.status_code == 404 and r.json() == {"detail": "Not Found"}


def test_unhandled_error_is_json_500(monkeypatch, tmp_path):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "x.db"))
    store.reset()

    def boom(_):
        raise RuntimeError("secret internals")
    monkeypatch.setattr(store, "get_deal", boom)
    r = TestClient(app, raise_server_exceptions=False).get("/api/deals/d_12345678/receipt")
    assert r.status_code == 500 and r.json() == {"detail": "internal server error"}
    store.reset()


def test_rate_limit_ip_from_proxy_header():
    from starlette.requests import Request

    def req(headers, host="10.0.0.1"):
        return Request({"type": "http", "headers": [(k.encode(), v.encode()) for k, v in headers.items()],
                        "client": (host, 1234)})
    assert config.client_ip(req({})) == "10.0.0.1"
    # The client forged the left entry; the proxy appended the real address on the right.
    assert config.client_ip(req({"x-forwarded-for": "1.2.3.4, 203.0.113.9"})) == "203.0.113.9"


@pytest.fixture()
def spa_dist(tmp_path, monkeypatch):
    import app.main as main
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text("<html>gawah-spa</html>")
    (dist / "assets" / "app.js").write_text("console.log(1)")
    (tmp_path / "secret.txt").write_text("outside dist")
    monkeypatch.setattr(main, "DIST", dist.resolve())
    return dist


def test_spa_serves_files_and_falls_back_to_index(client, spa_dist):
    assert client.get("/").text == "<html>gawah-spa</html>"
    assert client.get("/verify?id=d_8f2a1c3b").text == "<html>gawah-spa</html>"
    r = client.get("/assets/app.js")
    assert r.text == "console.log(1)" and "immutable" in r.headers["cache-control"]
    assert client.get("/%2e%2e/secret.txt").text == "<html>gawah-spa</html>"  # no escape from dist/


def test_placeholder_page_without_a_build(client, tmp_path, monkeypatch):
    import app.main as main
    monkeypatch.setattr(main, "DIST", tmp_path / "missing")
    r = client.get("/")
    assert r.status_code == 200 and "frontend has not been built" in r.text


# =========================================================================== Sarvam

class _FakeResponse:
    def __init__(self, status, body):
        self.status_code = status
        self._body = body

    def json(self):
        if isinstance(self._body, Exception):
            raise self._body
        return self._body


def _fake_post(monkeypatch, response=None, exc=None, calls=None):
    def post(url, **kwargs):
        if calls is not None:
            calls.append((url, kwargs))
        if exc:
            raise exc
        return response
    monkeypatch.setattr(sarvam.httpx, "post", post)


def test_stt_tts_without_key_is_400(client):
    r = client.post("/api/stt", files={"file": ("s.webm", b"x", "audio/webm")}, data={"lang": "hi"})
    assert r.status_code == 400 and r.json() == {"detail": "key not set"}
    r = client.post("/api/tts", json={"text": "नमस्ते", "lang": "hi"})
    assert r.status_code == 400 and r.json() == {"detail": "key not set"}


def test_stt_with_key(client, monkeypatch):
    monkeypatch.setenv("SARVAM_API_KEY", "sk_test")
    calls = []
    _fake_post(monkeypatch, _FakeResponse(200, {"transcript": " ನಾಳೆಯಿಂದ ಕೆಲಸ ", "request_id": "r"}), calls=calls)
    r = client.post("/api/stt", files={"file": ("s.webm", b"audio", "audio/webm")}, data={"lang": "kn"})
    assert r.status_code == 200 and r.json() == {"text": "ನಾಳೆಯಿಂದ ಕೆಲಸ"}
    url, kwargs = calls[0]
    assert url == "https://api.sarvam.ai/speech-to-text"
    assert kwargs["headers"] == {"api-subscription-key": "sk_test"}
    assert kwargs["data"] == {"language_code": "kn-IN"}


def test_tts_with_key_returns_wav(client, monkeypatch):
    import base64
    monkeypatch.setenv("SARVAM_API_KEY", "sk_test")
    wav = b"RIFF....WAVEfmt "
    calls = []
    _fake_post(monkeypatch, _FakeResponse(200, {"audios": [base64.b64encode(wav).decode()]}), calls=calls)
    r = client.post("/api/tts", json={"text": "ಹೌದು", "lang": "kn"})
    assert r.status_code == 200 and r.content == wav and r.headers["content-type"] == "audio/wav"
    assert calls[0][1]["json"] == {"text": "ಹೌದು", "language_code": "kn-IN"}


@pytest.mark.parametrize("response,exc,expect", [
    (_FakeResponse(403, {"error": {"message": "Invalid API key"}}), None, "Invalid API key"),
    (_FakeResponse(500, ValueError("html")), None, "(500)"),
    (_FakeResponse(200, ValueError("html")), None, "invalid response"),
    (_FakeResponse(200, {"audios": []}), None, "no audio"),
    (_FakeResponse(200, {"audios": ["!!notbase64!!"]}), None, "invalid audio"),
    (None, httpx.ConnectTimeout("slow"), "timed out"),
    (None, httpx.ConnectError("down"), "unreachable"),
])
def test_tts_upstream_failures_are_502(client, monkeypatch, response, exc, expect):
    monkeypatch.setenv("SARVAM_API_KEY", "sk_secret_value")
    _fake_post(monkeypatch, response, exc)
    r = client.post("/api/tts", json={"text": "hello", "lang": "en"})
    assert r.status_code == 502 and expect in r.json()["detail"]
    assert "sk_secret_value" not in r.text


def test_stt_upstream_without_transcript_is_502(client, monkeypatch):
    monkeypatch.setenv("SARVAM_API_KEY", "sk_test")
    _fake_post(monkeypatch, _FakeResponse(200, {"request_id": "r"}))
    r = client.post("/api/stt", files={"file": ("s.webm", b"audio", "audio/webm")}, data={"lang": "hi"})
    assert r.status_code == 502


def test_voice_input_validation(client, monkeypatch):
    monkeypatch.setenv("SARVAM_API_KEY", "sk_test")
    _fake_post(monkeypatch, exc=AssertionError("must not be called"))
    assert client.post("/api/tts", json={"text": "", "lang": "hi"}).status_code == 422
    assert client.post("/api/tts", json={"text": "x" * 2501, "lang": "hi"}).status_code == 422
    assert client.post("/api/tts", json={"text": "hi", "lang": "xx"}).status_code == 422
    # Urdu is a Gawah language but not a Sarvam one: a clean 400, and Sarvam is never called.
    r = client.post("/api/tts", json={"text": "ہاں", "lang": "ur"})
    assert r.status_code == 400 and "unsupported" in r.json()["detail"]
    r = client.post("/api/stt", files={"file": ("s.webm", b"", "audio/webm")}, data={"lang": "hi"})
    assert r.status_code == 400
    r = client.post("/api/stt", files={"file": ("s.webm", b"x", "audio/webm")}, data={"lang": "xx"})
    assert r.status_code == 422


def test_voice_is_rate_limited(client):
    for _ in range(30):
        assert client.post("/api/tts", json={"text": "hi", "lang": "hi"}).status_code == 400
    r = client.post("/api/tts", json={"text": "hi", "lang": "hi"})
    assert r.status_code == 429 and isinstance(r.json()["detail"], str)
    # a different client IP has its own budget
    assert client.post("/api/tts", json={"text": "hi", "lang": "hi"},
                       headers={"X-Forwarded-For": "198.51.100.7"}).status_code == 400


def test_utterance_is_rate_limited(client):
    deal_id = client.post("/api/deals", json={"name_a": "S", "lang_a": "hi",
                                              "name_b": "R", "lang_b": "kn"}).json()["id"]
    body = {"party": "a", "transcript": "800", "mode": "initial", "expected_field": None}
    for _ in range(30):  # refused for missing consent, but still counted
        assert client.post(f"/api/deals/{deal_id}/utterance", json=body).status_code == 409
    r = client.post(f"/api/deals/{deal_id}/utterance", json=body)
    assert r.status_code == 429 and isinstance(r.json()["detail"], str)


# =========================================================================== Gemini extractor

def test_get_extractor_is_rules_without_key(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    assert isinstance(llm.get_extractor(), RuleExtractor)
    assert isinstance(base.get_extractor(), RuleExtractor)  # P2's selector picks up ours


def test_get_extractor_is_llm_with_key(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "AIza_test")
    ex = llm.get_extractor()
    assert isinstance(ex, llm.LLMExtractor) and ex is llm.get_extractor()  # cached
    assert isinstance(base.get_extractor(), llm.LLMExtractor)
    monkeypatch.setenv("GEMINI_MODEL", "gemini-other")
    assert llm.get_extractor() is not ex


def test_parse_response_validates_each_field():
    text = json.dumps({"rate": "800", "unit": "day", "pay_schedule": "every saturday",
                       "work_hours": 30, "food_included": "true", "late_penalty_per_day": 0.0,
                       "start_date": "tomorrow", "invented": 1})
    assert llm.parse_response(text, None) == {"rate": 800, "unit": "day", "food_included": True,
                                              "late_penalty_per_day": 0, "start_date": "tomorrow"}
    assert llm.parse_response("```json\n{\"rate\": 900}\n```", None) == {"rate": 900}
    assert llm.parse_response(json.dumps({"rate": 800, "work_hours": 8}), "work_hours") == {"work_hours": 8}
    assert llm.parse_response(json.dumps({"rate": True}), None) == {}
    with pytest.raises(ValueError):
        llm.parse_response("[1, 2]", None)
    with pytest.raises(ValueError):
        llm.parse_response("not json", None)


def _llm(monkeypatch, answer):
    monkeypatch.setenv("GEMINI_API_KEY", "AIza_test")
    ex = llm.LLMExtractor("AIza_test", "gemini-test")
    prompts = []

    def ask(prompt):
        prompts.append(prompt)
        if isinstance(answer, Exception):
            raise answer
        return answer
    monkeypatch.setattr(ex, "_ask", ask)
    return ex, prompts


def test_llm_extracts_hinglish(monkeypatch):
    answer = json.dumps({"rate": 800, "unit": "day", "pay_schedule": "weekly_saturday", "work_hours": None,
                         "food_included": None, "late_penalty_per_day": None, "start_date": "tomorrow"})
    ex, prompts = _llm(monkeypatch, answer)
    out = ex.extract("Kal se kaam shuru, 800 rupaye roz, har shanivaar payment", "hi", "initial", None, Terms())
    assert out == Terms(rate=800, unit="day", pay_schedule="weekly_saturday", start_date="tomorrow")
    assert "Kal se kaam shuru" in prompts[0]


def test_llm_respects_merge_policy(monkeypatch):
    ex, _ = _llm(monkeypatch, json.dumps({"rate": 900}))
    assert ex.extract("900", "hi", "answer", None, Terms(rate=800)).rate == 800
    assert ex.extract("nahi, 900", "hi", "correction", None, Terms(rate=800)).rate == 900


@pytest.mark.parametrize("answer", [RuntimeError("quota"), "garbage", "[]"])
def test_llm_failure_falls_back_to_rules(monkeypatch, answer):
    ex, _ = _llm(monkeypatch, answer)
    out = ex.extract("aath sau roz milega", "hi", "initial", None, Terms())
    assert out.rate == 800 and out.unit == "day"


def test_llm_timeout_falls_back_to_rules(monkeypatch):
    import time
    monkeypatch.setattr(config, "GEMINI_TIMEOUT_S", 0.2)
    ex, _ = _llm(monkeypatch, "{}")
    monkeypatch.setattr(ex, "_ask", lambda prompt: time.sleep(2) or "{}")
    started = time.monotonic()
    out = ex.extract("8 ghante", "hi", "answer", "work_hours", Terms())
    assert out.work_hours == 8 and time.monotonic() - started < 1.5


def test_utterance_uses_llm_when_key_set(client, monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "AIza_test")
    ex, _ = _llm(monkeypatch, json.dumps({"rate": 1000, "unit": "week"}))
    monkeypatch.setattr(llm, "get_extractor", lambda: ex)
    deal_id = client.post("/api/deals", json={"name_a": "S", "lang_a": "hi",
                                              "name_b": "R", "lang_b": "kn"}).json()["id"]
    for party in "ab":
        client.post(f"/api/deals/{deal_id}/consent", json={"party": party, "transcript": "haan"})
    r = client.post(f"/api/deals/{deal_id}/utterance",
                    json={"party": "a", "transcript": "ek hazaar hafte ka", "mode": "initial", "expected_field": None})
    assert r.json()["deal"]["terms"]["rate"] == 1000 and r.json()["next_question"]["field"] == "pay_schedule"
