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
  /** False when the platform side that resolves system colours is missing; assumed true when absent. */
  systemColorsAvailable?(): boolean;
  storedColorScheme(): ColorSchemePreference;
  storeColorScheme(scheme: ColorSchemePreference): void;
  /** Nitro UI's Appearance override: a scheme, or `auto` to follow the system. */
  setAppearance(scheme: ColorScheme | "auto"): void;
  colorScheme(): ColorScheme;
  /** Calls `onChange` when the scheme or the system's palette may have changed. */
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

/** What system colour names resolve to without the native module, in iOS's default palette. */
const FALLBACK_COLORS: Record<ColorScheme, ThemeColors<string>> = {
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

let warnedMissing = false;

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
  warnedMissing = false;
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
  const missing = system.length > 0 && host.systemColorsAvailable?.() === false;
  if (missing && !warnedMissing && process.env.NODE_ENV !== "production") {
    warnedMissing = true;
    console.warn(
      "nitro-router: the native module is missing, so the theme's system colours use a built-in palette. Run nitro-ui prepare.",
    );
  }
  const native = system.length === 0 || missing ? [] : host.systemColors(system, scheme === "dark", dynamic);
  const colors = {} as ThemeColors<ResolvedColor>;
  COLOR_NAMES.forEach((name, index) => {
    const value = values[index];
    if (value === undefined) throw new Error(`The theme's ${scheme} ${name} colour has no ${platform} value.`);
    const systemIndex = typeof value === "string" ? system.indexOf(value) : -1;
    if (systemIndex === -1) {
      colors[name] = value;
      return;
    }
    if (missing) {
      colors[name] = FALLBACK_COLORS[scheme][name];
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

/**
 * Calls `onChange` when the theme may have changed. An Android dynamic palette follows the
 * wallpaper and configuration, so the host's report also drops the palette read before.
 */
export function subscribeTheme(onChange: () => void): () => void {
  const current = state;
  if (current === undefined) return () => {};
  return current.host.subscribe(() => {
    if (state === current && current.platform === "android" && current.definition.android?.dynamicColor === true) {
      current.cache.clear();
    }
    onChange();
  });
}

/** The theme for the scheme shown now, the same object until the theme changes. */
const currentTheme = () => (state === undefined ? undefined : getTheme());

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
  return useSyncExternalStore(subscribeTheme, currentTheme, currentTheme);
}
