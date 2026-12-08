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
import { THEME_FALLBACK_COLORS } from "./preamble";
import { materialSchemeSeed } from "./seed";

/** What the theme needs from the platform; flyck's native module and Nitro UI's Appearance in apps. */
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
  /**
   * Gives native controls the palette of the scheme shown, seeded from the theme's primary or the
   * wallpaper's with `dynamic`, and returns its roles in {@link CONTROL_ROLES} order, or none.
   */
  applyControlTheme?(primary: ResolvedColor, dynamic: boolean, dark: boolean): number[];
}

/** The colour roles of native controls' palette, in the order the host returns them. */
export const CONTROL_ROLES = [
  "surface",
  "surfaceContainer",
  "onSurface",
  "onSurfaceVariant",
  "primary",
  "outlineVariant",
  "surfaceContainerHigh",
] as const;

/** Native controls' palette, as 0xRRGGBBAA numbers; Android only. */
export type ControlPalette = Record<(typeof CONTROL_ROLES)[number], number>;

let applied: { theme: Theme; palette: ControlPalette | undefined } | undefined;

/**
 * Gives native controls the current theme's palette, once per theme object: each scheme and each
 * dynamic palette read is a new object.
 */
export function syncControlTheme(): void {
  const current = state;
  if (current === undefined) return;
  const theme = getTheme();
  if (theme === undefined || applied?.theme === theme) return;
  const dynamic = current.platform === "android" && current.definition.android?.dynamicColor === true;
  const seed = materialSchemeSeed(getTheme("light")?.colors.primary, theme.colors.primary);
  // framework-bars — begin
  // With dynamic colour the seed is the fallback for systems without a dynamic palette.
  const fallback = dynamic ? fallbackSeed() : undefined;
  const roles = current.host.applyControlTheme?.(fallback ?? seed, dynamic, theme.colorScheme === "dark") ?? [];
  // framework-bars — end
  applied = { theme, palette: paletteOf(roles) };
}

// tab-variants — begin
/**
 * The Material 3 seed Android's native controls and tab bar share: the light scheme's primary, or
 * `undefined` without a theme or with dynamic colour, where the wallpaper's roles apply instead.
 */
export function materialSeed(): ResolvedColorOf | undefined {
  const current = state;
  if (current === undefined || current.platform !== "android") return undefined;
  if (current.definition.android?.dynamicColor === true) return undefined;
  const theme = getTheme();
  return theme && materialSchemeSeed(getTheme("light")?.colors.primary, theme.colors.primary);
}
type ResolvedColorOf = NonNullable<ReturnType<typeof getTheme>>["colors"]["primary"];
// tab-variants — end

/** The roles a host returned as a palette, or undefined when it returned none. */
export function paletteOf(roles: readonly number[] | undefined): ControlPalette | undefined {
  if (roles?.length !== CONTROL_ROLES.length) return undefined;
  return Object.fromEntries(CONTROL_ROLES.map((role, index) => [role, roles[index]!])) as ControlPalette;
}

/** The palette native controls show now, when the platform reports one. */
export function controlPalette(): ControlPalette | undefined {
  syncControlTheme();
  return applied?.palette;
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
  secondaryText: "onSurfaceVariant",
};

/** The system colour each platform's secondary text takes when the theme names none. */
const SECONDARY_TEXT: Record<Platform, string> = { ios: "secondaryLabel", android: "onSurfaceVariant" };

/** What system colour names resolve to without the native module, in iOS's default palette. */
const FALLBACK_COLORS = THEME_FALLBACK_COLORS;

let warnedMissing = false;

const COLOR_NAMES = Object.keys(DYNAMIC_ROLES) as (keyof ThemeColors)[];

/** What system colour names resolve to without the native module, secondary text included. */
const FALLBACK_SECONDARY: Record<ColorScheme, string> = { light: "#3c3c4399", dark: "#ebebf599" };

const themeListeners = new Set<() => void>();
let stopHost: (() => void) | undefined;

let state:
  | {
      definition: ThemeDefinition<unknown>;
      platform: Platform;
      host: ThemeHost;
      cache: Map<ColorScheme, Theme>;
      /** Themes from before the last dynamic palette change, reused when it resolves the same. */
      previous: Map<ColorScheme, Theme>;
    }
  | undefined;

/**
 * Registers the app's `src/theme.ts`, for the platform the build is for, and applies the stored
 * colour scheme choice. flyck's entry calls it before the router is created.
 */
export function registerTheme(definition: ThemeDefinition<unknown> | undefined, platform: Platform, host: ThemeHost) {
  if (definition === undefined) {
    stopHost?.();
    stopHost = undefined;
    state = undefined;
    applied = undefined;
    return;
  }
  stopHost?.();
  stopHost = undefined;
  state = { definition, platform, host, cache: new Map(), previous: new Map() };
  applied = undefined;
  warnedMissing = false;
  seedAndroidPalette();
  const stored = host.storedColorScheme();
  if (stored !== "system") host.setAppearance(stored);
}

/**
 * On Android, seeds the native palette from a primary written as a colour before any role is
 * read, so roles such as `surface` come from the same scheme as the controls.
 */
function seedAndroidPalette() {
  const { definition, platform, host } = state!;
  // framework-bars — begin
  const dynamic = definition.android?.dynamicColor === true;
  if (platform !== "android" || (dynamic && fallbackSeed() === undefined)) return;
  // framework-bars — end
  let dark: boolean;
  try {
    dark = host.colorScheme() === "dark";
  } catch {
    // Before the first window the scheme is unknown; the first theme read applies the palette.
    return;
  }
  const primary = dynamic ? fallbackSeed()! : platformValue(definition.light.primary, platform);
  if (typeof primary === "number" || (typeof primary === "string" && host.isCssColor(primary))) {
    host.applyControlTheme?.(primary, dynamic, dark);
  }
}

// framework-bars — begin
/** The theme's fallback seed for dynamic colour, as a colour the host can seed from. */
function fallbackSeed(): ResolvedColor | undefined {
  const { definition, platform, host } = state!;
  const value = definition.android?.fallbackSeed;
  if (value === undefined) return undefined;
  const seed = platformValue(value, platform);
  return typeof seed === "number" || (typeof seed === "string" && host.isCssColor(seed)) ? seed : undefined;
}
// framework-bars — end

/** Whether the app defines a theme; without one, navigators keep the system's own colours. */
export function hasTheme(): boolean {
  return state !== undefined;
}

function platformValue(value: ThemeColorValue, platform: Platform) {
  return typeof value === "object" ? value[platform] : value;
}

function resolveColors(scheme: ColorScheme): Required<ThemeColors<ResolvedColor>> {
  const { definition, platform, host } = state!;
  const dynamic = platform === "android" && definition.android?.dynamicColor === true;
  const values = COLOR_NAMES.map((name) => {
    if (dynamic) return DYNAMIC_ROLES[name];
    const value = definition[scheme][name];
    return value === undefined && name === "secondaryText" ? SECONDARY_TEXT[platform] : platformValue(value!, platform);
  });
  // Strings that are not CSS colours are system colour names, resolved natively in one call.
  const system = values.filter((value): value is string => typeof value === "string" && !host.isCssColor(value));
  const missing = system.length > 0 && host.systemColorsAvailable?.() === false;
  if (missing && !warnedMissing && process.env.NODE_ENV !== "production") {
    warnedMissing = true;
    console.warn(
      "flyck: the native module is missing, so the theme's system colours use a built-in palette. Run nitro-ui prepare.",
    );
  }
  const native = system.length === 0 || missing ? [] : host.systemColors(system, scheme === "dark", dynamic);
  const colors = {} as Required<ThemeColors<ResolvedColor>>;
  COLOR_NAMES.forEach((name, index) => {
    const value = values[index];
    if (value === undefined) throw new Error(`The theme's ${scheme} ${name} colour has no ${platform} value.`);
    const systemIndex = typeof value === "string" ? system.indexOf(value) : -1;
    if (systemIndex === -1) {
      colors[name] = value;
      return;
    }
    if (missing) {
      colors[name] = FALLBACK_COLORS[scheme][name] ?? FALLBACK_SECONDARY[scheme];
      return;
    }
    const rgba = native[systemIndex];
    // The default secondary text colour falls back quietly on a platform side that lacks it.
    if (
      (rgba === undefined || rgba < 0) &&
      name === "secondaryText" &&
      definition[scheme].secondaryText === undefined
    ) {
      colors[name] = FALLBACK_SECONDARY[scheme];
      return;
    }
    if (rgba === undefined || rgba < 0) throw new Error(`"${value}" is not a ${platform} system colour.`);
    colors[name] = rgba;
  });
  return colors;
}

function sameColors(a: Theme["colors"], b: Theme["colors"]) {
  const keys = Object.keys(a) as (keyof Theme["colors"])[];
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key]);
}

/** The theme for a colour scheme, or for the scheme the app shows now; undefined without a theme. */
export function getTheme(scheme?: ColorScheme): Theme | undefined {
  if (state === undefined) return undefined;
  const colorScheme = scheme ?? state.host.colorScheme();
  let theme = state.cache.get(colorScheme);
  if (theme === undefined) {
    const colors = resolveColors(colorScheme);
    const previous = state.previous.get(colorScheme);
    // A palette read again that came out the same keeps its object, so nothing re-renders.
    theme =
      previous !== undefined && sameColors(previous.colors, colors)
        ? previous
        : { colors, tokens: (state.definition.tokens ?? {}) as ThemeTokens, colorScheme };
    state.previous.delete(colorScheme);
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
 * The app's colour scheme setting, `system` unless {@link setColorScheme} chose light or dark; it is
 * kept across launches. `useTheme().colorScheme` is the scheme shown, which `system` follows.
 */
export function getColorSchemePreference(): ColorSchemePreference {
  if (state === undefined) return "system";
  return state.host.storedColorScheme();
}

/**
 * Calls `onChange` when the theme may have changed. An Android dynamic palette follows the
 * wallpaper and configuration, so the host's report also drops the palette read before.
 */
export function subscribeTheme(onChange: () => void): () => void {
  const current = state;
  if (current === undefined) return () => {};
  // One host subscription for every consumer: the palette is dropped once per report, not once each.
  if (stopHost === undefined) {
    stopHost = current.host.subscribe(() => {
      if (state === current && current.platform === "android" && current.definition.android?.dynamicColor === true) {
        for (const [scheme, theme] of current.cache) current.previous.set(scheme, theme);
        current.cache.clear();
      }
      for (const listener of Array.from(themeListeners)) {
        try {
          listener();
        } catch (error) {
          console.error("flyck: a theme listener failed.", error);
        }
      }
    });
  }
  const listener = () => onChange();
  themeListeners.add(listener);
  return () => {
    themeListeners.delete(listener);
    if (themeListeners.size === 0 && state === current) {
      stopHost?.();
      stopHost = undefined;
    }
  };
}

/** The theme for the scheme shown now, the same object until the theme changes. */
const currentTheme = () => {
  if (state === undefined) return undefined;
  syncControlTheme();
  return getTheme();
};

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
