import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class"],
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: "#0e0e11",
        sidebar: "#131316",
        "card-dark": "#18191e",
        "card-hover": "#22232a",
        border: {
          subtle: "rgba(255, 255, 255, 0.07)",
          medium: "rgba(255, 255, 255, 0.14)",
        },
        pastel: {
          mint: {
            DEFAULT: "#d8f3e5",
            text: "#14532d",
            accent: "#16a34a",
          },
          ice: {
            DEFAULT: "#cff0f8",
            text: "#0c4a6e",
            accent: "#0284c7",
          },
          lavender: {
            DEFAULT: "#ece8fd",
            text: "#4c1d95",
            accent: "#7c5cfc",
          },
          coral: {
            DEFAULT: "#ffdcd5",
            text: "#7f1d1d",
            accent: "#e11d48",
          },
          amber: {
            DEFAULT: "#ffe9a8",
            text: "#78350f",
            accent: "#d97706",
          },
        },
      },
      borderRadius: {
        pill: "9999px",
        card: "28px",
        container: "32px",
      },
      fontFamily: {
        sans: ["var(--font-sans)", "DM Sans", "sans-serif"],
        display: ["var(--font-display)", "Plus Jakarta Sans", "sans-serif"],
        mono: ["var(--font-mono)", "Geist Mono", "ui-monospace", "monospace"],
        hand: ["var(--font-caveat)", "cursive"],
      },
      boxShadow: {
        glow: "0 0 25px -5px rgba(124, 92, 252, 0.3)",
        "pill-elevated": "0 10px 30px -5px rgba(0, 0, 0, 0.5)",
      },
      animation: {
        "fade-in": "fadeIn 0.2s ease-out",
        "scale-in": "scaleIn 0.25s cubic-bezier(0.22, 1, 0.36, 1) forwards",
      },
      keyframes: {
        fadeIn: {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
        scaleIn: {
          "0%": { opacity: "0", transform: "scale(0.96)" },
          "100%": { opacity: "1", transform: "scale(1)" },
        },
      },
    },
  },
  plugins: [],
};

export default config;
