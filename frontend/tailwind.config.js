/** @type {import('tailwindcss').Config} */

// One palette, defined as CSS variables in src/index.css. Black ground,
// off-white ink, hairline rules, and one sealing-wax red used only where it
// means something: the open mic, the correction, the seal.
const token = (name) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        paper: token("paper"),
        surface: token("surface"),
        raised: token("raised"),
        sunk: token("sunk"),
        ink: token("ink"),
        muted: token("muted"),
        line: { DEFAULT: token("line"), strong: token("line-strong") },
        brand: { DEFAULT: token("brand"), deep: token("brand-deep"), soft: token("brand-soft"), on: token("brand-on") },
        seal: { DEFAULT: token("seal"), soft: token("seal-soft"), ink: token("seal-ink") },
        good: { DEFAULT: token("good"), soft: token("good-soft") },
        bad: { DEFAULT: token("bad"), soft: token("bad-soft") },
        warn: { DEFAULT: token("warn"), soft: token("warn-soft") },
      },
      fontFamily: {
        sans: [
          '"IBM Plex Sans"',
          '"IBM Plex Sans Devanagari"',
          '"Noto Sans Kannada"',
          '"Noto Sans Tamil"',
          '"Noto Sans Telugu"',
          '"Noto Sans Malayalam"',
          '"Noto Sans Bengali"',
          '"Noto Sans Gujarati"',
          '"Noto Sans Gurmukhi"',
          '"Noto Nastaliq Urdu"',
          "system-ui",
          "sans-serif",
        ],
        mono: ['"IBM Plex Mono"', "ui-monospace", "Menlo", "monospace"],
        // The record's voice: headlines and the seal. Latin only; every other
        // script falls through to the sans stack above, glyph by glyph.
        display: ['"Instrument Serif"', '"IBM Plex Sans Devanagari"', '"IBM Plex Sans"', "Georgia", "serif"],
      },
      fontSize: {
        // Big, readable type: this app is used out loud, often on a phone, in sunlight.
        speak: ["1.75rem", { lineHeight: "2.4rem" }],
      },
      borderRadius: {
        DEFAULT: "4px",
        md: "6px",
        lg: "8px",
        xl: "12px",
        "2xl": "14px",
        "3xl": "18px",
      },
      boxShadow: {
        // A sheet on a desk: a top highlight and a long, soft fall-off.
        sheet: "0 1px 0 0 rgb(255 255 255 / 0.03) inset, 0 20px 40px -24px rgb(0 0 0 / 0.8)",
      },
      keyframes: {
        fade: {
          "0%": { opacity: "0", transform: "translateY(4px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        ring: {
          "0%": { opacity: "0.5", transform: "scale(1)" },
          "100%": { opacity: "0", transform: "scale(1.45)" },
        },
        bar: {
          "0%, 100%": { transform: "scaleY(0.35)" },
          "50%": { transform: "scaleY(1)" },
        },
        // The seal coming down on the paper: a little large, a little turned, then set.
        stamp: {
          "0%": { opacity: "0", transform: "scale(1.6) rotate(-14deg)" },
          "60%": { opacity: "1", transform: "scale(0.94) rotate(2deg)" },
          "100%": { opacity: "1", transform: "scale(1) rotate(0)" },
        },
        rise: {
          "0%": { opacity: "0", transform: "translateY(16px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        shimmer: {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
      },
      animation: {
        fade: "fade 360ms ease-out both",
        ring: "ring 2.6s ease-out infinite",
        bar: "bar 1.2s ease-in-out infinite",
        stamp: "stamp 700ms cubic-bezier(0.2, 0.9, 0.3, 1.2) both",
        rise: "rise 420ms cubic-bezier(0.2, 0.8, 0.2, 1) both",
        shimmer: "shimmer 1.6s linear infinite",
      },
    },
  },
  plugins: [],
};
