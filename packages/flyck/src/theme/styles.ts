import type { ColorScheme, ResolvedColor } from "./defineTheme";
import { THEME_COLOR_NAMES, themeColorVariable } from "./preamble";
import { getTheme, hasTheme, subscribeTheme } from "./useTheme";

export { THEME_COLOR_NAMES, themeColorVariable, themePreamble } from "./preamble";

/** Where theme colours go: `@flyck/style`'s root variables, keyed so one owner can replace its own. */
export type SetRootVariables = (key: string, variables: ThemeRootVariables | undefined) => void;

/** Custom property values per colour scheme; `all` holds in both. */
export interface ThemeRootVariables {
  all?: Readonly<Record<string, string>>;
  light?: Readonly<Record<string, string>>;
  dark?: Readonly<Record<string, string>>;
}

const KEY = "flyck:theme";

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
export function connectThemeStyles(set?: SetRootVariables): () => void {
  const push = () => (set ?? hooks?.setRootVariables)?.(KEY, themeVariables());
  connected += 1;
  push();
  const stop = subscribeTheme(push);
  return () => {
    connected -= 1;
    stop();
  };
}

/** What `@flyck/style` hands the theme: where theme colours go, and its styled-view inspector. */
export interface ThemeStyles {
  setRootVariables: SetRootVariables;
  inspectStyledViews?: (inspector: StyledViewInspector) => () => void;
}

/** A styled view the inspector reports: its class names and the native props they resolved to. */
export interface InspectedStyledView {
  id: string;
  component: string;
  className: string;
  native: { layout?: object; style?: object; text?: object };
}

/** Hears styled views mount, change and unmount. */
export interface StyledViewInspector {
  report(view: InspectedStyledView): void;
  remove(id: string): void;
}

let hooks: ThemeStyles | undefined;
let connected = 0;

/**
 * `@flyck/style` calls this when it loads. The theme works without it; with it, Tailwind and StyleX
 * classes get the theme's colours, including a theme that registered first.
 */
export function provideThemeStyles(next: ThemeStyles): void {
  hooks = next;
  if (connected > 0) next.setRootVariables(KEY, themeVariables());
}

/** The styled-view inspector `@flyck/style` provided, if it is installed. */
export const themeStyles = (): ThemeStyles | undefined => hooks;
