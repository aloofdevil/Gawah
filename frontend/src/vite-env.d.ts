/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "false" talks to a real backend; anything else keeps the mocks. */
  readonly VITE_USE_MOCK?: string;
  /** Override the API origin, e.g. http://localhost:8000/api. */
  readonly VITE_API_BASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
