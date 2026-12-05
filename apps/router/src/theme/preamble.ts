// Build-time side of theme colours in styles; imported by the style plugins in Node, so it stays free of
// runtime modules.
import type { ColorScheme, ThemeColors } from "./defineTheme";

/** The six theme colours, in the order `defineTheme` lists them. */
export const THEME_COLOR_NAMES = ["primary", "background", "card", "text", "border", "notification"] as const;

/**
 * The CSS variable a theme colour is read through: `--color-theme-primary` and so on. Tailwind turns
 * them into classes such as `bg-theme-primary` and `text-theme-text`; StyleX reads them as
 * `var(--color-theme-card)`.
 */
export const themeColorVariable = (name: keyof ThemeColors) => `--color-theme-${name}`;

/**
 * iOS's default palette: what classes resolve to until the app's theme is applied and in apps without
 * one, and what system colour names resolve to when the native module is missing.
 */
export const THEME_FALLBACK_COLORS: Record<ColorScheme, ThemeColors<string>> = {
  light: {
    primary: "#007aff",
    background: "#ffffff",
    card: "#f2f2f7",
    text: "#000000",
    border: "#c6c6c8",
    notification: "#ff3b30",
  },
  dark: {
    primary: "#0a84ff",
    background: "#000000",
    card: "#1c1c1e",
    text: "#ffffff",
    border: "#38383a",
    notification: "#ff453a",
  },
};

const declarations = (scheme: ColorScheme) =>
  THEME_COLOR_NAMES.map((name) => `${themeColorVariable(name)}: ${THEME_FALLBACK_COLORS[scheme][name]};`).join(" ");

/**
 * The CSS the style plugins add so theme colours exist at build time. Each colour depends on the colour
 * scheme, so every class reading one stays dynamic and picks up the values the app sets at runtime.
 */
export function themePreamble(front: "tailwind" | "stylex"): string {
  const light = front === "tailwind" ? `@theme { ${declarations("light")} }` : `:root { ${declarations("light")} }`;
  return `${light}\n@media (prefers-color-scheme: dark) { :root { ${declarations("dark")} } }\n`;
}
