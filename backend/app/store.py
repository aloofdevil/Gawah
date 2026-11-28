"""SQLite persistence: one table `deals(id TEXT PK, json TEXT)`.

Public API (fixed by contract 2.7):
    get_deal(deal_id) -> Deal | None
    save_deal(deal) -> None
    new_id() -> str
Extra:
    update_deal(deal_id, mutate) -> (Deal, result)   # atomic read-modify-write

DB location: $DB_PATH, else /data/gawah.db when /data is writable (Docker volume),
else backend/data/gawah.db for local dev.
"""

from __future__ import annotations

import os
import secrets
import sqlite3
import threading
from pathlib import Path
from typing import Callable, Optional, TypeVar

from app.models import DEAL_ID_RE, Deal

T = TypeVar("T")

# One process (uvicorn, single worker) -> a process-wide re-entrant lock is enough to
# serialise read-modify-write on deals. RLock so update_deal can call get/save.
_LOCK = threading.RLock()
_db_path: Optional[Path] = None


class DealNotFound(LookupError):
    pass


def _resolve_path() -> Path:
    env = os.environ.get("DB_PATH", "").strip()
    if env:
        return Path(env)
    docker_dir = Path("/data")
    if docker_dir.is_dir() and os.access(docker_dir, os.W_OK):
        return docker_dir / "gawah.db"
    return Path(__file__).resolve().parents[1] / "data" / "gawah.db"


def db_path() -> Path:
    global _db_path
    with _LOCK:
        if _db_path is None:
            path = _resolve_path()
            path.parent.mkdir(parents=True, exist_ok=True)
            with _connect(path) as conn:
                conn.execute("PRAGMA journal_mode=WAL")
                conn.execute("CREATE TABLE IF NOT EXISTS deals (id TEXT PRIMARY KEY, json TEXT NOT NULL)")
            _db_path = path
        return _db_path


def reset(path: Optional[str | Path] = None) -> None:
    """Point the store at a different file (tests). None = re-read DB_PATH."""
    global _db_path
    with _LOCK:
        _db_path = None
        if path is not None:
            os.environ["DB_PATH"] = str(path)
        db_path()


def _connect(path: Path) -> sqlite3.Connection:
    return sqlite3.connect(path, timeout=10)


def get_deal(deal_id: str) -> Optional[Deal]:
    if not isinstance(deal_id, str) or not DEAL_ID_RE.match(deal_id):
        return None
    with _LOCK, _connect(db_path()) as conn:
        row = conn.execute("SELECT json FROM deals WHERE id = ?", (deal_id,)).fetchone()
    return Deal.model_validate_json(row[0]) if row else None


def save_deal(deal: Deal) -> None:
    # Re-validate the whole object so nothing invalid is ever persisted.
    data = Deal.model_validate(deal.model_dump()).model_dump_json()
    with _LOCK, _connect(db_path()) as conn:
        conn.execute(
            "INSERT INTO deals (id, json) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET json = excluded.json",
            (deal.id, data),
        )


def new_id() -> str:
    """d_ + 8 random hex chars (cryptographically random), unused in the DB."""
    with _LOCK:
        while True:
            candidate = "d_" + secrets.token_hex(4)
            if get_deal(candidate) is None:
                return candidate


def update_deal(deal_id: str, mutate: Callable[[Deal], T]) -> tuple[Deal, T]:
    """Load, mutate in place, save — atomically. If `mutate` raises, nothing is saved."""
    with _LOCK:
        deal = get_deal(deal_id)
        if deal is None:
            raise DealNotFound(deal_id)
        result = mutate(deal)
        save_deal(deal)
        return deal, result
