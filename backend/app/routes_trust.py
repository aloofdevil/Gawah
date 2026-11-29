"""Trust + voice endpoints (contract 2.5): audio, seal, receipt, verify, stt, tts.

  * /seal only when both parties confirmed (409 otherwise); afterwards the deal is read-only
  * /verify never errors on a bad receipt: it answers valid=false with the reason
  * /stt and /tts need SARVAM_API_KEY (400 "key not set" without it, 502 if Sarvam fails)
Every error is {"detail": "<message>"}.
"""

from __future__ import annotations

import hashlib
from typing import Any

from fastapi import APIRouter, Body, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field
from starlette.concurrency import run_in_threadpool

from app import seal as sealing
from app import config, store
from app.config import RATE_LIMIT, limiter
from app.models import Deal, Lang
from app.voice import sarvam

router = APIRouter(prefix="/api", tags=["trust"])

MAX_AUDIO_BYTES = 5 * 1024 * 1024  # a ~30 s webm clip is well under 1 MB
MAX_AUDIO_HASHES = 200  # same bound as P2's MAX_TRANSCRIPTS: one recording per utterance


class TtsIn(BaseModel):
    model_config = ConfigDict(extra="ignore")
    text: str = Field(min_length=1, max_length=sarvam.MAX_TTS_CHARS)
    lang: Lang


def _update(deal_id: str, mutate):
    try:
        return store.update_deal(deal_id, mutate)
    except store.DealNotFound:
        raise HTTPException(status_code=404, detail="deal not found") from None


async def _read_capped(file: UploadFile) -> bytes:
    data = await file.read(MAX_AUDIO_BYTES + 1)
    if len(data) > MAX_AUDIO_BYTES:
        raise HTTPException(status_code=413, detail=f"audio file is larger than {MAX_AUDIO_BYTES // (1024 * 1024)} MB")
    if not data:
        raise HTTPException(status_code=400, detail="audio file is empty")
    return data


def _voice_error(exc: sarvam.VoiceError) -> HTTPException:
    return HTTPException(status_code=exc.status, detail=exc.detail)


# --------------------------------------------------------------------------- seal / receipt / verify

@router.post("/deals/{deal_id}/audio")
async def upload_audio(deal_id: str, file: UploadFile = File(...)) -> dict:
    digest = hashlib.sha256(await _read_capped(file)).hexdigest()

    def mutate(deal: Deal) -> None:
        if deal.status == "sealed":
            raise HTTPException(status_code=409, detail="deal is sealed and can no longer change")
        if len(deal.audio_hashes) >= MAX_AUDIO_HASHES:
            raise HTTPException(status_code=409, detail="too many recordings on this deal")
        deal.audio_hashes.append(digest)

    _update(deal_id, mutate)
    return {"sha256": digest}


@router.post("/deals/{deal_id}/seal")
def seal_deal(deal_id: str) -> dict:
    def mutate(deal: Deal) -> None:
        if deal.seal is not None:
            return  # already sealed: answer with the existing seal (a double tap is not an error)
        if deal.confirmations.a is not True or deal.confirmations.b is not True:
            raise HTTPException(status_code=409, detail="both parties must confirm before sealing")
        deal.seal = sealing.make_seal(deal)
        deal.status = "sealed"

    deal, _ = _update(deal_id, mutate)
    return {"hash": deal.seal.hash, "sealed_at": deal.seal.sealed_at}


@router.get("/deals/{deal_id}/receipt")
def get_receipt(deal_id: str) -> dict:
    deal = store.get_deal(deal_id)
    if deal is None:
        raise HTTPException(status_code=404, detail="deal not found")
    if deal.seal is None:
        raise HTTPException(status_code=409, detail="deal is not sealed yet")
    return sealing.receipt(deal)


@router.post("/verify")
def verify(receipt: Any = Body(...)) -> dict:
    return sealing.verify(receipt)


# --------------------------------------------------------------------------- voice (Sarvam)

@router.post("/stt")
@limiter.limit(RATE_LIMIT)
async def stt(request: Request, file: UploadFile = File(...), lang: Lang = Form(...)) -> dict:
    # `request` is required by slowapi.
    if not config.has_sarvam():  # before reading the upload
        raise HTTPException(status_code=400, detail="key not set")
    audio = await _read_capped(file)
    try:
        text = await run_in_threadpool(sarvam.stt, audio, lang, file.filename or "speech.webm",
                                       file.content_type or "application/octet-stream")
    except sarvam.VoiceError as exc:
        raise _voice_error(exc) from None
    return {"text": text}


@router.post("/tts")
@limiter.limit(RATE_LIMIT)
def tts(request: Request, body: TtsIn) -> Response:
    try:
        audio = sarvam.tts(body.text, body.lang)
    except sarvam.VoiceError as exc:
        raise _voice_error(exc) from None
    return Response(content=audio, media_type="audio/wav")
