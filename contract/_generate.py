import json, hashlib, copy, os

OUT = "D:/gawah/contract"
SEAL_FIELDS = ["id","parties","terms","consent","confirmations","transcripts","audio_hashes","sealed_at"]

def canonical(payload):
    return json.dumps({k: payload[k] for k in SEAL_FIELDS}, sort_keys=True, ensure_ascii=False, separators=(",", ":"))

def sha(payload):
    return hashlib.sha256(canonical(payload).encode("utf-8")).hexdigest()

def write(name, obj):
    with open(os.path.join(OUT, name), "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)
        f.write("\n")

parties = {
    "a": {"name": "Suresh", "lang": "hi", "role": "employer"},
    "b": {"name": "Raju",   "lang": "kn", "role": "worker"},
}

deal_new = {
    "id": "d_8f2a1c3b",
    "deal_type": "wage",
    "status": "drafting",
    "parties": parties,
    "terms": {
        "rate": None, "unit": None, "pay_schedule": None,
        "work_hours": None, "food_included": None,
        "late_penalty_per_day": None, "start_date": None,
    },
    "consent": {"a": None, "b": None},
    "confirmations": {"a": None, "b": None},
    "transcripts": [],
    "audio_hashes": [],
    "seal": None,
    "created_at": "2026-11-28T09:59:00Z",
}
write("deal_new.json", deal_new)

deal_after_speak = copy.deepcopy(deal_new)
deal_after_speak["consent"] = {"a": True, "b": True}
deal_after_speak["terms"].update({
    "rate": 800, "unit": "day", "pay_schedule": "weekly_saturday", "start_date": "tomorrow",
})
deal_after_speak["transcripts"] = [
    {"party": "a", "text": "Kal se kaam shuru, 800 rupaye roz, har shanivaar payment",
     "lang": "hi", "mode": "initial", "field": None, "at": "2026-11-28T10:00:00Z"},
]
write("deal_after_speak.json", deal_after_speak)

deal_confirming = copy.deepcopy(deal_after_speak)
deal_confirming["status"] = "confirming"
deal_confirming["terms"].update({"work_hours": 8, "food_included": True, "late_penalty_per_day": 50})
deal_confirming["transcripts"] += [
    {"party": "a", "text": "8 ghante", "lang": "hi", "mode": "answer",
     "field": "work_hours", "at": "2026-11-28T10:00:40Z"},
    {"party": "a", "text": "haan khana milega", "lang": "hi", "mode": "answer",
     "field": "food_included", "at": "2026-11-28T10:01:05Z"},
    {"party": "a", "text": "50 rupaye extra roz", "lang": "hi", "mode": "answer",
     "field": "late_penalty_per_day", "at": "2026-11-28T10:01:30Z"},
]
write("deal_confirming.json", deal_confirming)

deal_sealed = copy.deepcopy(deal_confirming)
deal_sealed["status"] = "sealed"
deal_sealed["confirmations"] = {"a": True, "b": True}
deal_sealed["transcripts"] += [
    {"party": "a", "text": "haan manzoor", "lang": "hi", "mode": "answer",
     "field": None, "at": "2026-11-28T10:02:10Z"},
    {"party": "b", "text": "\u0cb9\u0ccc\u0ca6\u0cc1", "lang": "kn", "mode": "answer",
     "field": None, "at": "2026-11-28T10:02:45Z"},
]
sealed_at = "2026-11-28T10:03:00Z"
payload = {k: copy.deepcopy(deal_sealed[k]) for k in SEAL_FIELDS[:-1]}
payload["sealed_at"] = sealed_at
h = sha(payload)
deal_sealed["seal"] = {"hash": h, "sealed_at": sealed_at}
write("deal_sealed.json", deal_sealed)

write("receipt_valid.json", {"payload": payload, "hash": h})

tampered = copy.deepcopy(payload)
tampered["terms"]["rate"] = 650
write("receipt_tampered.json", {"payload": tampered, "hash": h})

print("seal hash:", h)
