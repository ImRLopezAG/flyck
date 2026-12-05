import { setRootVariables, type RootVariables } from "@nitro-router/style";
import type { ColorScheme, ResolvedColor } from "./defineTheme";
import { THEME_COLOR_NAMES, themeColorVariable } from "./preamble";
import { getTheme, hasTheme, subscribeTheme } from "./useTheme";

export { THEME_COLOR_NAMES, themeColorVariable, themePreamble } from "./preamble";

const KEY = "nitro-router:theme";

/** A resolved colour as CSS: numbers are 0xRRGGBBAA. */
const cssColor = (color: ResolvedColor) =>
  typeof color === "number" ? `#${(color >>> 0).toString(16).padStart(8, "0")}` : color;

function variablesFor(scheme: ColorScheme): Record<string, string> {
  const { colors } = getTheme(scheme)!;
  return Object.fromEntries(THEME_COLOR_NAMES.map((name) => [themeColorVariable(name), cssColor(colors[name])]));
}

/** The app theme's colours per scheme as style variables, or undefined without a theme. */
export function themeVariables(): { light: Record<string, string>; dark: Record<string, string> } | undefined {
  if (!hasTheme()) return undefined;
  return { light: variablesFor("light"), dark: variablesFor("dark") };
}

/**
 * Hands the registered theme's colours to Tailwind and StyleX classes, and again whenever the theme
 * changes, as when Android's dynamic palette follows a new wallpaper. System colours are resolved
 * natively, so they stay the platform's own. Returns a function that stops following the theme.
 */
export function connectThemeStyles(
  set: (key: string, variables: RootVariables | undefined) => void = setRootVariables,
): () => void {
  set(KEY, themeVariables());
  return subscribeTheme(() => set(KEY, themeVariables()));
}
