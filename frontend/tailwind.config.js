/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontSize: {
        // Big, readable type: this app is used out loud, often on a phone, in sunlight.
        speak: ["1.75rem", { lineHeight: "2.4rem" }],
      },
    },
  },
  plugins: [],
};
