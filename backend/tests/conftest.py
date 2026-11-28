"""Shared test setup: every test starts with a fresh rate-limit budget.

The limiter counts in memory per client IP, and every TestClient is the same
"client", so without this a long suite would eventually see 429s.
"""

import pytest

from app.config import limiter


@pytest.fixture(autouse=True)
def _fresh_rate_limit():
    limiter.reset()
    yield
