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
        sunk: token("sunk"),
        ink: token("ink"),
        muted: token("muted"),
        line: token("line"),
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
      },
      fontSize: {
        // Big, readable type: this app is used out loud, often on a phone, in sunlight.
        speak: ["1.75rem", { lineHeight: "2.4rem" }],
      },
      borderRadius: {
        DEFAULT: "4px",
        md: "4px",
        lg: "6px",
        xl: "6px",
        "2xl": "6px",
        "3xl": "8px",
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
      },
      animation: {
        fade: "fade 360ms ease-out both",
        ring: "ring 2.6s ease-out infinite",
        bar: "bar 1.2s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
