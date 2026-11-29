"""Part 4 end-to-end run over HTTP against a running server (not collected by pytest).

    docker compose up            # or, from backend/: uvicorn app.main:app --port 8000
    python backend/tests/e2e_part4.py http://127.0.0.1:8000/api

Suresh (hi) + Raju (kn) consent -> Devanagari sentence #1 -> gap questions -> readbacks ->
Raju says ಇಲ್ಲ and corrects to 900 in Kannada -> both yes -> seal -> tampered receipt caught.
Uses only the standard library. Exits non-zero if any check fails.
"""

import json
import sys
import urllib.error
import urllib.request

BASE = sys.argv[1].rstrip("/") if len(sys.argv) > 1 else "http://127.0.0.1:8000/api"
failures = 0


def call(method, path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE + path, method=method, data=data,
                                 headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req) as resp:
            return resp.status, json.loads(resp.read())
    except urllib.error.HTTPError as err:
        return err.code, json.loads(err.read())


def check(label, condition, detail=""):
    global failures
    print(("PASS " if condition else "FAIL ") + label + (f"  [{detail}]" if detail and not condition else ""))
    failures += 0 if condition else 1


def post(path, body=None):
    return call("POST", path, body)


def main():
    _, deal = post("/deals", {"name_a": "Suresh", "lang_a": "hi", "name_b": "Raju", "lang_b": "kn"})
    i = deal["id"]
    check("1 setup -> drafting, id format", deal["status"] == "drafting" and i.startswith("d_") and len(i) == 10)
    check("1 consent A (हाँ)", post(f"/deals/{i}/consent", {"party": "a", "transcript": "हाँ"})[1]["result"] == "yes")
    check("1 consent B (ಹೌದು)", post(f"/deals/{i}/consent", {"party": "b", "transcript": "ಹೌದು"})[1]["result"] == "yes")

    _, out = post(f"/deals/{i}/utterance", {"party": "a", "mode": "initial", "expected_field": None,
                                           "transcript": "कल से काम शुरू, 800 रुपये रोज़, हर शनिवार पेमेंट"})
    said = {k: out["deal"]["terms"][k] for k in ("rate", "unit", "pay_schedule", "start_date")}
    check("2 sentence #1 (Devanagari) -> 4 terms",
          said == {"rate": 800, "unit": "day", "pay_schedule": "weekly_saturday", "start_date": "tomorrow"}, said)

    asked = []
    for answer in ["8 घंटे", "हाँ खाना मिलेगा", "50 रुपये रोज़ ज़्यादा"]:
        question = out["next_question"]
        asked.append(question["field"])
        check(f"2 question '{question['field']}' asked in Hindi", question["lang"] == "hi")
        _, out = post(f"/deals/{i}/utterance", {"party": "a", "transcript": answer, "mode": "answer",
                                               "expected_field": question["field"]})
    check("2 asks hours, food, late", asked == ["work_hours", "food_included", "late_penalty_per_day"], asked)
    check("2 -> confirming, no question", out["deal"]["status"] == "confirming" and out["next_question"] is None)

    _, rb_a = call("GET", f"/deals/{i}/readback?party=a")
    check("3 readback A in Hindi", rb_a["lang"] == "hi" and "800 रुपये" in rb_a["text"], rb_a)
    check("3 A says haan", post(f"/deals/{i}/confirm", {"party": "a", "transcript": "हाँ"})[1]["result"] == "yes")
    _, rb_b = call("GET", f"/deals/{i}/readback?party=b")
    check("4 readback B in Kannada", rb_b["lang"] == "kn" and "800 ರೂಪಾಯಿ" in rb_b["text"], rb_b)
    check("4 B says ಇಲ್ಲ", post(f"/deals/{i}/confirm", {"party": "b", "transcript": "ಇಲ್ಲ"})[1]["result"] == "no")
    status, body = post(f"/deals/{i}/seal")
    check("4 seal refused while B said no (409)", status == 409, (status, body))

    _, out = post(f"/deals/{i}/utterance", {"party": "b", "transcript": "ಇಲ್ಲ, 900 ರೂಪಾಯಿ", "mode": "correction",
                                           "expected_field": None})
    check("4 B corrects in Kannada -> 900, confirmations reset",
          out["deal"]["terms"]["rate"] == 900 and out["deal"]["confirmations"] == {"a": None, "b": None},
          out["deal"]["terms"])
    for party, text in [("a", "haan manzoor"), ("b", "ಹೌದು")]:
        call("GET", f"/deals/{i}/readback?party={party}")
        check(f"4 {party} confirms again",
              post(f"/deals/{i}/confirm", {"party": party, "transcript": text})[1]["result"] == "yes")

    status, seal = post(f"/deals/{i}/seal")
    check("5 seal -> 200 + 64-hex hash", status == 200 and len(seal.get("hash", "")) == 64, (status, seal))
    status, body = post(f"/deals/{i}/utterance", {"party": "a", "transcript": "1000", "mode": "correction",
                                                 "expected_field": None})
    check("5 sealed deal is read-only (409)", status == 409, (status, body))
    status, text = call("GET", f"/deals/{i}/readback?party=b")
    check("5 readback still works after seal (WhatsApp text)", status == 200 and "900" in text["text"])

    _, receipt = call("GET", f"/deals/{i}/receipt")
    _, verdict = post("/verify", receipt)
    check("6 untouched receipt verifies", verdict["valid"] is True, verdict)
    receipt["payload"]["terms"]["rate"] = 800
    _, verdict = post("/verify", receipt)
    rate = [f for f in verdict["changed_fields"] if f["field"] == "rate"]
    check("6 tampered rate -> invalid, names rate 800 vs 900",
          verdict["valid"] is False and rate and rate[0]["receipt_value"] == 800 and rate[0]["original_value"] == 900,
          verdict)

    status, err = call("GET", "/deals/d_00000000")
    check("errors are {detail: string}", status == 404 and isinstance(err.get("detail"), str))
    status, err = post("/deals", {"name_a": "", "lang_a": "xx"})
    check("422 is flattened to a string", status == 422 and isinstance(err.get("detail"), str), err)

    print(f"\n{'ALL PASS' if not failures else f'{failures} FAILED'} - deal {i}")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
