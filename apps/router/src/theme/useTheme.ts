import { useSyncExternalStore } from "react";
import type {
  ColorScheme,
  ColorSchemePreference,
  ResolvedColor,
  Theme,
  ThemeColors,
  ThemeColorValue,
  ThemeDefinition,
  ThemeTokens,
} from "./defineTheme";

/** What the theme needs from the platform; nitro-router's native module and Nitro UI's Appearance in apps. */
export interface ThemeHost {
  /** Each system colour as 0xRRGGBBAA, or -1 for an unknown name. */
  systemColors(names: string[], dark: boolean, dynamic: boolean): number[];
  storedColorScheme(): ColorSchemePreference;
  storeColorScheme(scheme: ColorSchemePreference): void;
  /** Nitro UI's Appearance override: a scheme, or `auto` to follow the system. */
  setAppearance(scheme: ColorScheme | "auto"): void;
  colorScheme(): ColorScheme;
  subscribe(onChange: () => void): () => void;
  /** Whether a string is a CSS colour, which is kept as it is. */
  isCssColor(value: string): boolean;
}

type Platform = "ios" | "android";

/** The Material roles the six colours take from Android's dynamic palette. */
const DYNAMIC_ROLES: ThemeColors<string> = {
  primary: "primary",
  background: "surface",
  card: "surfaceContainer",
  text: "onSurface",
  border: "outlineVariant",
  notification: "error",
};

const COLOR_NAMES = Object.keys(DYNAMIC_ROLES) as (keyof ThemeColors)[];

let state:
  | { definition: ThemeDefinition<unknown>; platform: Platform; host: ThemeHost; cache: Map<ColorScheme, Theme> }
  | undefined;

/**
 * Registers the app's `src/theme.ts`, for the platform the build is for, and applies the stored
 * colour scheme choice. nitro-router's entry calls it before the router is created.
 */
export function registerTheme(definition: ThemeDefinition<unknown> | undefined, platform: Platform, host: ThemeHost) {
  if (definition === undefined) {
    state = undefined;
    return;
  }
  state = { definition, platform, host, cache: new Map() };
  const stored = host.storedColorScheme();
  if (stored !== "system") host.setAppearance(stored);
}

/** Whether the app defines a theme; without one, navigators keep the system's own colours. */
export function hasTheme(): boolean {
  return state !== undefined;
}

function platformValue(value: ThemeColorValue, platform: Platform) {
  return typeof value === "object" ? value[platform] : value;
}

function resolveColors(scheme: ColorScheme): ThemeColors<ResolvedColor> {
  const { definition, platform, host } = state!;
  const dynamic = platform === "android" && definition.android?.dynamicColor === true;
  const values = COLOR_NAMES.map((name) =>
    dynamic ? DYNAMIC_ROLES[name] : platformValue(definition[scheme][name], platform),
  );
  // Strings that are not CSS colours are system colour names, resolved natively in one call.
  const system = values.filter((value): value is string => typeof value === "string" && !host.isCssColor(value));
  const native = system.length === 0 ? [] : host.systemColors(system, scheme === "dark", dynamic);
  const colors = {} as ThemeColors<ResolvedColor>;
  COLOR_NAMES.forEach((name, index) => {
    const value = values[index];
    if (value === undefined) throw new Error(`The theme's ${scheme} ${name} colour has no ${platform} value.`);
    const systemIndex = typeof value === "string" ? system.indexOf(value) : -1;
    if (systemIndex === -1) {
      colors[name] = value;
      return;
    }
    const rgba = native[systemIndex];
    if (rgba === undefined || rgba < 0) throw new Error(`"${value}" is not a ${platform} system colour.`);
    colors[name] = rgba;
  });
  return colors;
}

/** The theme for a colour scheme, or for the scheme the app shows now; undefined without a theme. */
export function getTheme(scheme?: ColorScheme): Theme | undefined {
  if (state === undefined) return undefined;
  const colorScheme = scheme ?? state.host.colorScheme();
  let theme = state.cache.get(colorScheme);
  if (theme === undefined) {
    theme = {
      colors: resolveColors(colorScheme),
      tokens: (state.definition.tokens ?? {}) as ThemeTokens,
      colorScheme,
    };
    state.cache.set(colorScheme, theme);
  }
  return theme;
}

/**
 * Switches the app to a colour scheme, or back to following the system with `system`. The choice
 * is kept across launches.
 */
export function setColorScheme(scheme: ColorSchemePreference): void {
  if (state === undefined) throw new Error("setColorScheme needs a theme: export defineTheme(...) from src/theme.ts.");
  state.host.storeColorScheme(scheme);
  state.host.setAppearance(scheme === "system" ? "auto" : scheme);
}

const subscribe = (onChange: () => void) => state?.host.subscribe(onChange) ?? (() => {});
const currentScheme = () => state?.host.colorScheme();

const results = new WeakMap<Theme, UseThemeResult>();

/** What `useTheme()` returns. */
export interface UseThemeResult extends Theme {
  setColorScheme: typeof setColorScheme;
}

/**
 * The app's theme from `src/theme.ts` for the colour scheme it shows, re-rendering when the
 * scheme changes, and `setColorScheme` to choose one.
 */
export function useTheme(): UseThemeResult {
  const theme = useOptionalTheme();
  if (theme === undefined) throw new Error("useTheme needs a theme: export defineTheme(...) from src/theme.ts.");
  let result = results.get(theme);
  if (result === undefined) {
    result = { ...theme, setColorScheme };
    results.set(theme, result);
  }
  return result;
}

/** The current theme for navigators, re-rendering on a scheme change; undefined without a theme. */
export function useOptionalTheme(): Theme | undefined {
  const scheme = useSyncExternalStore(subscribe, currentScheme, currentScheme);
  return scheme === undefined ? undefined : getTheme(scheme);
}
