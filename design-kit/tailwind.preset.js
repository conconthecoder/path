/** Path design profile for Tailwind.
 *
 * Tailwind v3, in tailwind.config.js:
 *   presets: [require("./design/tailwind.preset.js")]
 *
 * The stylesheet is still required. This preset only maps tokens.
 * Path components are square. Do not reach for rounded-lg, shadow-md, or a second accent.
 * `muted` and `accent` match the theme slots and are not panel fills.
 */

/** @type {import('tailwindcss').Config} */
const preset = {
  darkMode: "class",
  theme: {
    extend: {
      colors: {
        background: "#000000",
        foreground: "#ffffff",
        card: "#000000",
        "card-foreground": "#ffffff",
        popover: "#000000",
        "popover-foreground": "#ffffff",
        primary: "#ffffff",
        "primary-foreground": "#000000",
        secondary: "#141414",
        "secondary-foreground": "#ffffff",
        muted: "#141414",
        "muted-foreground": "#9a9a9a",
        accent: "#161616",
        "accent-foreground": "#ffffff",
        destructive: "#ffffff",
        border: "rgba(255, 255, 255, 0.16)",
        input: "rgba(255, 255, 255, 0.20)",
        ring: "#ffffff",
        path: {
          black: "#000000",
          white: "#ffffff",
          muted: "#9a9a9a",
          faint: "#6f6f6f",
          placeholder: "#8f8f8f",
          quiet: "#cfcfcf",
          icon: "#c4c4c4",
          step: "#d4d4d4",
          done: "#8f8f8f",
          progress: "#c8b99a",
          edge: "#6a6a6a",
          "edge-blocked": "#8a8a8a",
        },
      },
      fontFamily: {
        sans: ['"Geist Variable"', "ui-sans-serif", "system-ui", "sans-serif"],
      },
      fontSize: {
        "path-tag": ["0.75rem", { lineHeight: "1.5" }],
        "path-label": ["0.8125rem", { lineHeight: "1.5" }],
        "path-nav": ["0.875rem", { lineHeight: "1.5" }],
        "path-body": ["0.9375rem", { lineHeight: "1.625" }],
        "path-step": ["1rem", { lineHeight: "1.5" }],
        "path-dialog": ["1.125rem", { lineHeight: "1.5", letterSpacing: "-0.02em", fontWeight: "500" }],
        "path-sub": ["1.25rem", { lineHeight: "1.25" }],
        "path-now": ["1.35rem", { lineHeight: "1.375", letterSpacing: "-0.03em", fontWeight: "500" }],
        "path-card": ["1.375rem", { lineHeight: "1.5", letterSpacing: "-0.03em", fontWeight: "500" }],
        "path-card-lg": ["1.5rem", { lineHeight: "1.5", letterSpacing: "-0.03em", fontWeight: "500" }],
        "path-hero": ["1.65rem", { lineHeight: "1.25", letterSpacing: "-0.03em", fontWeight: "500" }],
        "path-hero-lg": ["1.85rem", { lineHeight: "1.25", letterSpacing: "-0.03em", fontWeight: "500" }],
        "path-title": ["1.75rem", { lineHeight: "1.5", letterSpacing: "-0.03em", fontWeight: "500" }],
        "path-title-lg": ["2rem", { lineHeight: "1.5", letterSpacing: "-0.03em", fontWeight: "500" }],
      },
      letterSpacing: {
        path: "-0.011em",
        "path-tight": "-0.02em",
        "path-tighter": "-0.03em",
      },
      spacing: {
        "shell-top": "2.25rem",
        "shell-x": "1.5rem",
        "shell-bottom": "4.5rem",
        "shell-top-lg": "7.5rem",
        "shell-bottom-lg": "6rem",
        hit: "2.75rem",
      },
      maxWidth: {
        shell: "40rem",
        measure: "24rem",
        "measure-md": "28rem",
      },
      borderRadius: {
        path: "0px",
        node: "8px",
      },
      borderWidth: {
        path: "1px",
        "path-strong": "2px",
      },
      boxShadow: {
        path: "none",
        "path-autofill": "0 0 0 1000px #000000 inset",
      },
      zIndex: {
        drag: "2",
        overlay: "50",
        skip: "80",
      },
      transitionDuration: {
        pop: "160ms",
        dialog: "100ms",
        progress: "500ms",
      },
      transitionTimingFunction: {
        path: "ease-out",
      },
    },
  },
}

module.exports = preset
