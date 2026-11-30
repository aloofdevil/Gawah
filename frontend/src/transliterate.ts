// When a browser has no voice for a language, read it with the Hindi voice.
//
// India's Brahmic scripts were encoded in Unicode in parallel blocks, letter for
// letter: क is U+0915, and the same consonant is U+0A15 in Gurmukhi, U+0A95 in
// Gujarati, U+0995 in Bengali, U+0C95 in Kannada, and so on. Moving a sentence
// into Devanagari is mostly subtracting a constant, and a Hindi voice can then
// read it out.
//
// How it sounds depends on the language. Marathi is already Devanagari, so it
// sounds natural. Punjabi, Gujarati and Bengali are close to Hindi and come out
// clearly. Kannada, Telugu, Tamil and Malayalam come out understandable, with a
// Hindi accent. That is still far better than silence for someone who cannot
// read the big text: the alternative on Chrome for Windows, which has no voice
// for nine of the eleven languages.
//
// Urdu is written in a different script altogether and is left alone.

import type { Lang } from "./types";

/** First code point of each script's block. Devanagari's is 0x0900. */
const BLOCK: Partial<Record<Lang, number>> = {
  mr: 0x0900,
  hi: 0x0900,
  bn: 0x0980,
  pa: 0x0a00,
  gu: 0x0a80,
  ta: 0x0b80,
  te: 0x0c00,
  kn: 0x0c80,
  ml: 0x0d00,
};

const VIRAMA = "्";

/** Characters whose parallel slot means something else, or nothing. */
const SPECIAL: Record<number, string> = {
  // Gurmukhi
  0x0a70: "ं", // tippi: a nasal, like anusvara
  0x0a72: "इ", // iri, a vowel carrier
  0x0a73: "उ", // ura, a vowel carrier
  0x0a75: VIRAMA + "य", // yakash: a subscript ya
  // Bengali
  0x09ce: "त" + VIRAMA, // khanda ta
  0x09f0: "र", // Assamese ra
  0x09f1: "व", // Assamese wa
  // Malayalam chillus: a consonant with no vowel after it
  0x0d54: "म" + VIRAMA,
  0x0d55: "य" + VIRAMA,
  0x0d56: "ळ" + VIRAMA,
  0x0d7a: "ण" + VIRAMA,
  0x0d7b: "न" + VIRAMA,
  0x0d7c: "र" + VIRAMA,
  0x0d7d: "ल" + VIRAMA,
  0x0d7e: "ळ" + VIRAMA,
  0x0d7f: "क" + VIRAMA,
  0x0d4e: "र" + VIRAMA, // dot reph: a ra with no vowel
};

/** Devanagari code points a Hindi voice knows (assigned, in the 0900–097F block). */
function isDevanagari(code: number): boolean {
  return (
    (code >= 0x0900 && code <= 0x0939) ||
    (code >= 0x093c && code <= 0x094d) ||
    (code >= 0x0950 && code <= 0x0954) ||
    (code >= 0x0958 && code <= 0x097f)
  );
}

/** Can this language be read by a Hindi voice once moved into Devanagari? */
export function readableAsDevanagari(lang: Lang): boolean {
  return BLOCK[lang] !== undefined && lang !== "hi";
}

/** The same sentence in Devanagari. Latin names, digits and punctuation pass through. */
export function toDevanagari(text: string, lang: Lang): string {
  const base = BLOCK[lang];
  if (base === undefined || base === 0x0900) return text;
  const chars = Array.from(text);
  let out = "";
  for (let i = 0; i < chars.length; i += 1) {
    const code = chars[i]!.codePointAt(0)!;
    if (code < base || code > base + 0x7f) {
      out += chars[i];
      continue;
    }
    // Gurmukhi addak doubles the consonant after it.
    if (code === 0x0a71) {
      const next = chars[i + 1]?.codePointAt(0);
      if (next !== undefined && next >= 0x0a15 && next <= 0x0a39) {
        out += String.fromCodePoint(next - 0x100) + VIRAMA;
      }
      continue;
    }
    if (SPECIAL[code] !== undefined) {
      out += SPECIAL[code];
      continue;
    }
    // Length marks (Bengali, Kannada, Telugu, Malayalam): spelling, not sound.
    if (code - base >= 0x55 && code - base <= 0x57) continue;
    const mapped = code - base + 0x0900;
    out += isDevanagari(mapped) ? String.fromCodePoint(mapped) : chars[i];
  }
  // Letters Devanagari has only for writing Dravidian sounds; a Hindi voice may
  // skip them, so they become the nearest letter it certainly reads.
  return Array.from(out, (c) => HINDI_NEAREST[c] ?? c).join("");
}

const HINDI_NEAREST: Record<string, string> = {
  "ऎ": "ए", // short e → ए
  "ऒ": "ओ", // short o → ओ
  "ॆ": "े", // short e sign → े
  "ॊ": "ो", // short o sign → ो
  "ऩ": "न", // ऩ → न
  "ऱ": "र", // ऱ → र
  "ऴ": "ळ", // ऴ → ळ
};
