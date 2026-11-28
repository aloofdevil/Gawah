// ApiError lives here, not in api.ts, so mocks.ts can throw it too: api.ts
// imports mocks.ts, so mocks.ts cannot import api.ts back.
//
// It matters that the mock throws the same error type as the network. The 409
// recovery in App.tsx keys off `status`, and a mock that rejects with a plain
// Error quietly exempts itself from that path — so the dev build would behave
// one way and the real build another.

/** Carries the backend's {"detail": "..."} message and the HTTP status. */
export class ApiError extends Error {
  status: number;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
  }
}
