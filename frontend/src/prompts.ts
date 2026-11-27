// App-side spoken strings, in each person's own language.
//
// The backend owns every string about the *terms* (questions and readbacks come
// from templates.py — contract rule 2.6.7). These are only the app's own
// prompts: consent, "say haan or nahi", and the correction prompt. They are
// templates too; nothing here is translated or generated at runtime.

import type { Lang } from "./types";

export function consentPrompt(name: string, lang: Lang): string {
  switch (lang) {
    case "hi":
      return `${name}, क्या आप यह सौदा रिकॉर्ड करने के लिए तैयार हैं? हाँ या नहीं कहिए।`;
    case "kn":
      return `${name}, ಈ ಒಪ್ಪಂದವನ್ನು ದಾಖಲಿಸಲು ನೀವು ಒಪ್ಪುತ್ತೀರಾ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಹೇಳಿ.`;
    default:
      return `${name}, do you agree to record this deal? Say yes or no.`;
  }
}

export function confirmPrompt(name: string, lang: Lang): string {
  switch (lang) {
    case "hi":
      return `${name}, क्या यह सही है? हाँ या नहीं कहिए।`;
    case "kn":
      return `${name}, ಇದು ಸರಿಯೇ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಹೇಳಿ.`;
    default:
      return `${name}, is this correct? Say yes or no.`;
  }
}

export function unclearPrompt(lang: Lang): string {
  switch (lang) {
    case "hi":
      return "कृपया हाँ या नहीं कहिए।";
    case "kn":
      return "ದಯವಿಟ್ಟು ಹೌದು ಅಥವಾ ಇಲ್ಲ ಹೇಳಿ.";
    default:
      return "Please say yes or no.";
  }
}

export function correctionPrompt(lang: Lang): string {
  switch (lang) {
    case "hi":
      return "क्या गलत है? सही बात बोलिए।";
    case "kn":
      return "ಏನು ತಪ್ಪಾಗಿದೆ? ಸರಿಯಾದದ್ದನ್ನು ಹೇಳಿ.";
    default:
      return "What is wrong? Say the correct thing.";
  }
}

export function speakPrompt(name: string, lang: Lang): string {
  switch (lang) {
    case "hi":
      return `${name}, पूरा सौदा एक बार में बोलिए।`;
    case "kn":
      return `${name}, ಪೂರ್ತಿ ಒಪ್ಪಂದವನ್ನು ಒಮ್ಮೆಗೇ ಹೇಳಿ.`;
    default:
      return `${name}, say the whole deal in one go.`;
  }
}

/** Big yes/no button faces, shown after two unclear answers. */
export const YES_FACE: Record<Lang, string> = {
  hi: "हाँ",
  kn: "ಹೌದು",
  en: "Yes",
};

export const NO_FACE: Record<Lang, string> = {
  hi: "नहीं",
  kn: "ಇಲ್ಲ",
  en: "No",
};

/** What gets typed when someone taps a yes/no button. */
export const YES_TRANSCRIPT: Record<Lang, string> = {
  hi: "haan",
  kn: "houdu",
  en: "yes",
};

export const NO_TRANSCRIPT: Record<Lang, string> = {
  hi: "nahi",
  kn: "illa",
  en: "no",
};
