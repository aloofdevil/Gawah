"""Tamper-evident seal: SHA-256 over the deal's canonical JSON (contract 2.2, P3 Sat 11-1).

The sealed payload is exactly SEAL_FIELDS, serialized with sorted keys, no whitespace
and ensure_ascii=False, then hashed as UTF-8. This matches contract/_generate.py, so
contract/receipt_valid.json verifies against this code byte for byte.

verify() never trusts the receipt: it recomputes the hash from the receipt's payload,
compares it with the hash stored in the database at seal time, and names every field
that differs from the stored deal.
"""

from __future__ import annotations

import hashlib
import json
from typing import Any, Optional

from app import store
from app.models import Deal, Seal, now_iso
from app.scenarios import FIELDS

SEAL_FIELDS: tuple[str, ...] = (
    "id", "parties", "terms", "consent", "confirmations", "transcripts", "audio_hashes", "sealed_at",
)

_TERMS = set(FIELDS)  # every scenario's terms


def payload(deal: Deal, sealed_at: str) -> dict[str, Any]:
    """The receipt payload: the sealed fields of `deal`, as plain JSON values."""
    data = deal.model_dump(mode="json")
    out = {k: data[k] for k in SEAL_FIELDS if k != "sealed_at"}
    out["sealed_at"] = sealed_at
    return out


def canonical(p: dict[str, Any]) -> str:
    return json.dumps({k: p[k] for k in SEAL_FIELDS}, sort_keys=True, ensure_ascii=False,
                      separators=(",", ":"))


def digest(p: dict[str, Any]) -> str:
    return hashlib.sha256(canonical(p).encode("utf-8")).hexdigest()


def make_seal(deal: Deal, sealed_at: Optional[str] = None) -> Seal:
    sealed_at = sealed_at or now_iso()
    return Seal(hash=digest(payload(deal, sealed_at)), sealed_at=sealed_at)


def receipt(deal: Deal) -> dict[str, Any]:
    """{payload, hash} for a sealed deal (GET /deals/{id}/receipt)."""
    if deal.seal is None:
        raise ValueError("deal is not sealed")
    return {"payload": payload(deal, deal.seal.sealed_at), "hash": deal.seal.hash}


# --------------------------------------------------------------------------- verify

def _same(a: Any, b: Any) -> bool:
    # Compare as canonical JSON: in Python 800 == 800.0 and True == 1, but they hash differently.
    return json.dumps(a, sort_keys=True, ensure_ascii=False) == json.dumps(b, sort_keys=True, ensure_ascii=False)


def _shown(value: Any) -> Any:
    """Scalars as-is; objects/lists as compact JSON so the verify table stays readable."""
    if isinstance(value, (dict, list)):
        return json.dumps(value, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    return value


_MISSING = object()


def _diff(path: str, got: Any, want: Any, out: list[dict[str, Any]]) -> None:
    if isinstance(got, dict) and isinstance(want, dict):
        for key in sorted(set(got) | set(want), key=str):
            _diff(f"{path}.{key}" if path else str(key), got.get(key, _MISSING), want.get(key, _MISSING), out)
        return
    if isinstance(got, list) and isinstance(want, list):
        for i in range(max(len(got), len(want))):
            _diff(f"{path}[{i}]", got[i] if i < len(got) else _MISSING,
                  want[i] if i < len(want) else _MISSING, out)
        return
    if got is _MISSING or want is _MISSING or not _same(got, want):
        out.append({
            "field": path,
            "receipt_value": None if got is _MISSING else _shown(got),
            "original_value": None if want is _MISSING else _shown(want),
        })


def changed_fields(got: dict[str, Any], original: dict[str, Any]) -> list[dict[str, Any]]:
    """Every leaf that differs between a receipt payload and the sealed original.
    Terms are named bare ("rate"), as on the verify screen; everything else by path
    ("parties.b.name", "transcripts[2].text")."""
    out: list[dict[str, Any]] = []
    for key in SEAL_FIELDS:
        _diff(key, got.get(key, _MISSING), original.get(key, _MISSING), out)
    for change in out:
        head, _, rest = change["field"].partition(".")
        if head == "terms" and rest in _TERMS:
            change["field"] = rest
    return out


def _result(valid: bool, reason: str, changed: Optional[list] = None) -> dict[str, Any]:
    return {"valid": valid, "reason": reason, "changed_fields": changed or []}


def verify(rec: Any) -> dict[str, Any]:
    """POST /verify. Always answers {valid, reason, changed_fields}; a malformed or
    unknown receipt is an invalid receipt, not a server error."""
    if not isinstance(rec, dict) or not isinstance(rec.get("payload"), dict) or not isinstance(rec.get("hash"), str):
        return _result(False, "This is not a Gawah receipt (it needs a payload and a hash).")
    got = rec["payload"]
    deal = store.get_deal(got.get("id")) if isinstance(got.get("id"), str) else None
    if deal is None or deal.seal is None:
        return _result(False, "No sealed deal with this id was found.")

    original = payload(deal, deal.seal.sealed_at)
    if digest(original) != deal.seal.hash:
        # The stored record no longer matches its own seal: the database was edited.
        return _result(False, "The stored deal no longer matches its seal; it cannot be trusted.")

    changed = changed_fields(got, original)
    if changed:
        n = len(changed)
        return _result(False, f"This receipt does not match the sealed deal: {n} field{'s' if n != 1 else ''} changed.",
                       changed)
    if rec["hash"] != deal.seal.hash:
        return _result(False, "The seal hash on this receipt was altered.",
                       [{"field": "hash", "receipt_value": rec["hash"], "original_value": deal.seal.hash}])
    # No field differs and the hashes agree; recompute anyway so validity never rests on the diff alone.
    if digest(got) != deal.seal.hash:
        return _result(False, "This receipt does not match its seal.")
    return _result(True, "Seal matches. Nothing was changed.")
