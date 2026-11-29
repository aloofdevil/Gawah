// App-side spoken strings, in each person's own language.
//
// The backend owns every string about the *terms* (questions and readbacks come
// from templates.py — contract rule 2.6.7). These are only the app's own
// prompts: consent, "say haan or nahi", and the correction prompt. They are
// templates too, kept per language in i18n/locales; nothing is translated or
// generated at runtime.

import { say } from "./i18n";
import { LANG_CODES } from "./i18n/languages";
import type { Lang } from "./types";

export const consentPrompt = (name: string, lang: Lang) => say(lang, "consent", { name });
export const confirmPrompt = (name: string, lang: Lang) => say(lang, "confirm", { name });
export const unclearPrompt = (lang: Lang) => say(lang, "unclear");
export const correctionPrompt = (lang: Lang) => say(lang, "correction");
export const speakPrompt = (name: string, lang: Lang) => say(lang, "speak", { name });

const perLang = (key: Parameters<typeof say>[1]) =>
  Object.fromEntries(LANG_CODES.map((lang) => [lang, say(lang, key)])) as Record<Lang, string>;

/** Big yes/no button faces, shown after two unclear answers. */
export const YES_FACE = perLang("yes");
export const NO_FACE = perLang("no");

/** What gets sent when someone taps a yes/no button (the backend understands it). */
export const YES_TRANSCRIPT = perLang("yesTranscript");
export const NO_TRANSCRIPT = perLang("noTranscript");
