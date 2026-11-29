// Every language Gawah speaks, in one place. Keep in step with the backend's
// app/i18n/__init__.py (LANGUAGES) — the same codes, locales and directions.
//
// To add a language: add it here, add a messages file in ./locales, register it
// in ./index.tsx, and add the backend pack.

export const LANGUAGES = [
  { code: "en", native: "English", english: "English", locale: "en-IN", rtl: false },
  { code: "hi", native: "हिंदी", english: "Hindi", locale: "hi-IN", rtl: false },
  { code: "kn", native: "ಕನ್ನಡ", english: "Kannada", locale: "kn-IN", rtl: false },
  { code: "ta", native: "தமிழ்", english: "Tamil", locale: "ta-IN", rtl: false },
  { code: "te", native: "తెలుగు", english: "Telugu", locale: "te-IN", rtl: false },
  { code: "ml", native: "മലയാളം", english: "Malayalam", locale: "ml-IN", rtl: false },
  { code: "mr", native: "मराठी", english: "Marathi", locale: "mr-IN", rtl: false },
  { code: "bn", native: "বাংলা", english: "Bengali", locale: "bn-IN", rtl: false },
  { code: "gu", native: "ગુજરાતી", english: "Gujarati", locale: "gu-IN", rtl: false },
  { code: "pa", native: "ਪੰਜਾਬੀ", english: "Punjabi", locale: "pa-IN", rtl: false },
  { code: "ur", native: "اردو", english: "Urdu", locale: "ur-IN", rtl: true },
] as const;

export type Lang = (typeof LANGUAGES)[number]["code"];
export type SpeechLocale = (typeof LANGUAGES)[number]["locale"];

export const LANG_CODES: Lang[] = LANGUAGES.map((l) => l.code);

export const SPEECH_LOCALE = Object.fromEntries(
  LANGUAGES.map((l) => [l.code, l.locale]),
) as Record<Lang, SpeechLocale>;

/** "हिंदी (Hindi)" — the name in its own script, then in English. */
export const LANG_LABEL = Object.fromEntries(
  LANGUAGES.map((l) => [l.code, l.code === "en" ? l.native : `${l.native} (${l.english})`]),
) as Record<Lang, string>;

export const ENGLISH_NAME = Object.fromEntries(
  LANGUAGES.map((l) => [l.code, l.english]),
) as Record<Lang, string>;

export function isRtl(lang: Lang): boolean {
  return LANGUAGES.some((l) => l.code === lang && l.rtl);
}

export function isLang(value: unknown): value is Lang {
  return typeof value === "string" && (LANG_CODES as string[]).includes(value);
}

/** Attributes for an element whose text is in `lang`: right script, right direction. */
export function langProps(lang: Lang): { lang: Lang; dir: "rtl" | "ltr" } {
  return { lang, dir: isRtl(lang) ? "rtl" : "ltr" };
}
