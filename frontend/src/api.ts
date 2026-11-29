// One function per endpoint in the contract (Part 2.5).
//
// Mocks are on by default so screens can be built before the backend exists.
// Point it at a real backend without touching code:
//   VITE_USE_MOCK=false npm run dev          (talks to /api, Vite proxies to 8000)
//   VITE_USE_MOCK=false VITE_API_BASE=http://localhost:8000/api npm run dev

import { mockApi } from "./mocks";
import type {
  ConfigResponse,
  CreateDealRequest,
  Deal,
  HealthResponse,
  Lang,
  PartyId,
  Receipt,
  ReadbackResponse,
  Scenario,
  SealResponse,
  SttResponse,
  TermField,
  UtteranceMode,
  UtteranceResponse,
  VerifyResponse,
  YesNoResponse,
} from "./types";

/** Mocks unless explicitly switched off, so a fresh clone always runs. */
export const USE_MOCK = import.meta.env.VITE_USE_MOCK !== "false";

/** Same-origin in production; FastAPI serves the API at /api/*. */
const BASE = import.meta.env.VITE_API_BASE ?? "/api";

// Defined in errors.ts so mocks.ts can throw it too; re-exported here because
// this is where callers expect to find it.
export { ApiError } from "./errors";
import { ApiError } from "./errors";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, init);
  } catch {
    throw new ApiError(0, "Cannot reach the server. Check your connection.");
  }

  if (!response.ok) {
    let detail = `Request failed (${response.status})`;
    try {
      // The contract says {"detail": "..."}; slowapi's rate limiter answers
      // with {"error": "..."} of its own, so accept either.
      const body = (await response.json()) as { detail?: string; error?: string };
      if (body?.detail) detail = body.detail;
      else if (body?.error) detail = body.error;
    } catch {
      // Non-JSON error body; keep the generic message.
    }
    if (response.status === 429) {
      detail = "Too many requests just now. Wait a moment, then try again.";
    }
    if (response.status >= 500) {
      detail = "The server had a problem. Try that again.";
    }
    throw new ApiError(response.status, detail);
  }

  return (await response.json()) as T;
}

function postJson<T>(path: string, body: unknown): Promise<T> {
  return request<T>(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

// ---- endpoints ---------------------------------------------------------------

export function health(): Promise<HealthResponse> {
  if (USE_MOCK) return mockApi.health();
  return request<HealthResponse>("/health");
}

export function getConfig(): Promise<ConfigResponse> {
  if (USE_MOCK) return mockApi.config();
  return request<ConfigResponse>("/config");
}

/** Every scenario, its roles, terms and button labels, in `lang`. */
export function getScenarios(lang: Lang): Promise<Scenario[]> {
  if (USE_MOCK) return mockApi.scenarios(lang);
  return request<Scenario[]>(`/scenarios?lang=${lang}`);
}

export function createDeal(body: CreateDealRequest): Promise<Deal> {
  if (USE_MOCK) return mockApi.createDeal(body);
  return postJson<Deal>("/deals", body);
}

export function getDeal(id: string): Promise<Deal> {
  if (USE_MOCK) return mockApi.getDeal(id);
  return request<Deal>(`/deals/${id}`);
}

export function sendConsent(
  id: string,
  party: PartyId,
  transcript: string,
): Promise<YesNoResponse> {
  if (USE_MOCK) return mockApi.consent(id, party, transcript);
  return postJson<YesNoResponse>(`/deals/${id}/consent`, { party, transcript });
}

export function sendUtterance(
  id: string,
  party: PartyId,
  transcript: string,
  mode: UtteranceMode,
  expectedField: TermField | null,
): Promise<UtteranceResponse> {
  if (USE_MOCK) return mockApi.utterance(id, party, transcript, mode, expectedField);
  return postJson<UtteranceResponse>(`/deals/${id}/utterance`, {
    party,
    transcript,
    mode,
    expected_field: expectedField,
  });
}

export function getReadback(id: string, party: PartyId): Promise<ReadbackResponse> {
  if (USE_MOCK) return mockApi.readback(id, party);
  return request<ReadbackResponse>(`/deals/${id}/readback?party=${party}`);
}

export function sendConfirm(
  id: string,
  party: PartyId,
  transcript: string,
): Promise<YesNoResponse> {
  if (USE_MOCK) return mockApi.confirm(id, party, transcript);
  return postJson<YesNoResponse>(`/deals/${id}/confirm`, { party, transcript });
}

export function uploadAudio(id: string, file: Blob): Promise<{ sha256: string }> {
  if (USE_MOCK) return mockApi.audio(id, file);
  const form = new FormData();
  form.append("file", file, "utterance.webm");
  return request<{ sha256: string }>(`/deals/${id}/audio`, { method: "POST", body: form });
}

export function sealDeal(id: string): Promise<SealResponse> {
  if (USE_MOCK) return mockApi.seal(id);
  return request<SealResponse>(`/deals/${id}/seal`, { method: "POST" });
}

export function getReceipt(id: string): Promise<Receipt> {
  if (USE_MOCK) return mockApi.receipt(id);
  return request<Receipt>(`/deals/${id}/receipt`);
}

export function verifyReceipt(receipt: Receipt): Promise<VerifyResponse> {
  if (USE_MOCK) return mockApi.verify(receipt);
  return postJson<VerifyResponse>("/verify", receipt);
}

/** Server-side speech-to-text (Sarvam). 400 "key not set" when no key. */
export function serverStt(file: Blob, lang: Lang): Promise<SttResponse> {
  const form = new FormData();
  form.append("file", file, "speech.webm");
  form.append("lang", lang);
  return request<SttResponse>("/stt", { method: "POST", body: form });
}

/** How long a server transcript may take before we use Chrome's instead. */
const STT_TIMEOUT_MS = 8000;

/**
 * Server transcript of a recording, or null — never an error. No key, a 429, a
 * 502 from Sarvam, a timeout or an empty result all mean "use what Chrome
 * heard", which the person has already seen on screen.
 */
export async function transcribeOnServer(file: Blob, lang: Lang): Promise<string | null> {
  let timer = 0;
  try {
    const result = await Promise.race([
      serverStt(file, lang),
      new Promise<never>((_, fail) => {
        timer = window.setTimeout(() => fail(new Error("timed out")), STT_TIMEOUT_MS);
      }),
    ]);
    const text = result.text?.trim();
    return text ? text : null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

/** Server-side text-to-speech (Sarvam). Returns WAV audio, or 400 with no key. */
export async function serverTts(text: string, lang: Lang): Promise<Blob> {
  const response = await fetch(`${BASE}/tts`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, lang }),
  });
  if (!response.ok) {
    let detail = `TTS failed (${response.status})`;
    try {
      const body = (await response.json()) as { detail?: string };
      if (body?.detail) detail = body.detail;
    } catch {
      // keep generic message
    }
    throw new ApiError(response.status, detail);
  }
  return await response.blob();
}
