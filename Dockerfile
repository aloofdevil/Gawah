# One container (contract 2.1): FastAPI serves /api/* and the built frontend at /, port 8000.

# ---- stage 1: build the frontend ---------------------------------------------
FROM node:20-slim AS web
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
# The frontend defaults to mock data; the image must talk to the real backend.
ENV VITE_USE_MOCK=false
RUN npm run build

# ---- stage 2: the API, serving the build -------------------------------------
FROM python:3.11-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1
WORKDIR /app/backend
COPY backend/requirements.txt ./
RUN pip install -r requirements.txt
COPY backend/app ./app
COPY --from=web /app/frontend/dist /app/frontend/dist

# Unprivileged user; /data is the SQLite volume (store.py uses /data/gawah.db when writable).
RUN useradd --create-home --uid 10001 gawah && mkdir -p /data && chown gawah:gawah /data
USER gawah
VOLUME ["/data"]

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD python -c "import os,urllib.request; urllib.request.urlopen(f'http://127.0.0.1:{os.environ.get(\"PORT\",\"8000\")}/api/health', timeout=4)"
# One worker on purpose (in-process DB lock + in-memory rate limit). Render sets $PORT.
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
