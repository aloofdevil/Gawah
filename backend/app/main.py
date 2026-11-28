"""The one process: FastAPI serves the API at /api/* and the built frontend at / (contract 2.1).

Run from backend/:  uvicorn app.main:app --port 8000
Keep it to one worker: store.py serialises writes with an in-process lock, and the
rate limiter counts in memory.
"""

from __future__ import annotations

import logging
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from slowapi.errors import RateLimitExceeded

from app import config, routes_deal, routes_trust

log = logging.getLogger("gawah")

# Docker copies the build to /app/frontend/dist next to /app/backend; locally it is
# frontend/dist in the repo. Both are <repo>/frontend/dist relative to this file.
DIST = (Path(__file__).resolve().parents[2] / "frontend" / "dist").resolve()

app = FastAPI(title="Gawah", version="1.0.0")
app.state.limiter = config.limiter


# --------------------------------------------------------------------------- errors: always {"detail": "message"}

@app.exception_handler(RequestValidationError)
async def flat_422(request: Request, exc: RequestValidationError) -> JSONResponse:
    # FastAPI's default puts a list in `detail`; the contract (and P1's ApiError) wants a string.
    errors = exc.errors()
    e = errors[0] if errors else {}
    loc = ".".join(str(p) for p in e.get("loc", []) if p != "body")
    msg = e.get("msg", "invalid request")
    return JSONResponse(status_code=422, content={"detail": f"{loc}: {msg}" if loc else msg})


@app.exception_handler(RateLimitExceeded)
async def too_many(request: Request, exc: RateLimitExceeded) -> JSONResponse:
    return JSONResponse(status_code=429, content={"detail": f"rate limit exceeded: {exc.detail}"})


@app.exception_handler(Exception)
async def crashed(request: Request, exc: Exception) -> JSONResponse:
    log.exception("unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(status_code=500, content={"detail": "internal server error"})


# --------------------------------------------------------------------------- API

@app.get("/api/health", tags=["meta"])
def health() -> dict:
    return {"ok": True}


@app.get("/api/config", tags=["meta"])
def get_config() -> dict:
    return config.public_config()


app.include_router(routes_deal.router)
app.include_router(routes_trust.router)


# --------------------------------------------------------------------------- frontend (SPA)

_PLACEHOLDER = """<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Gawah</title></head>
<body style="font-family:system-ui;max-width:36rem;margin:3rem auto;padding:0 1rem">
<h1>Gawah</h1><p>The API is running (<a href="/api/health">/api/health</a>,
<a href="/docs">/docs</a>), but the frontend has not been built.</p>
<p>Run <code>npm run build</code> in <code>frontend/</code>, or use <code>docker compose up</code>.</p>
</body></html>"""


@app.get("/{path:path}", include_in_schema=False)
def spa(path: str):
    # Unknown API paths are a JSON 404, never the SPA page.
    if path == "api" or path.startswith("api/"):
        raise HTTPException(status_code=404, detail="Not Found")
    index = DIST / "index.html"
    if not index.is_file():
        return HTMLResponse(_PLACEHOLDER)
    if path:
        candidate = (DIST / path).resolve()
        # is_relative_to blocks ../ escapes out of dist/.
        if candidate.is_relative_to(DIST) and candidate.is_file():
            cache = "public, max-age=31536000, immutable" if path.startswith("assets/") else "no-cache"
            return FileResponse(candidate, headers={"Cache-Control": cache})
    # Client-side routes (/verify, /verify?id=...) get index.html.
    return FileResponse(index, headers={"Cache-Control": "no-cache"})
