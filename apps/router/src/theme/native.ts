import { Appearance, processColor } from "nitro-ui-renderer";
import type { RouterTheme } from "../specs/RouterTheme.nitro";
import { loadHybrid } from "../native/hybrid";
import { primaryWindow, subscribeAppState } from "../state/appState";
import type { ColorSchemePreference } from "./defineTheme";
import type { ThemeHost } from "./useTheme";

const PREFERENCES: readonly string[] = ["light", "dark", "system"];

/**
 * The theme's platform side: system colours and the stored scheme from nitro-router's native
 * module, and the scheme itself from Nitro UI's Appearance. Without the native module, as in an
 * app whose native project was not rebuilt since nitro-router was added, system colour names do
 * not resolve and the choice lasts until the app closes.
 */
export function createNativeThemeHost(): ThemeHost {
  const module = loadHybrid<RouterTheme>("RouterTheme", (error) => {
    if (process.env.NODE_ENV !== "production") {
      console.warn(
        "nitro-router: the native module is missing, so system theme colours do not resolve. Run nitro-ui prepare.",
        error,
      );
    }
  });
  let preference: ColorSchemePreference = "system";
  return {
    systemColorsAvailable: () => module !== undefined,
    systemColors: (names, dark, dynamic) => module?.systemColors(names, dark, dynamic) ?? names.map(() => -1),
    storedColorScheme() {
      const stored = module?.storedColorScheme() ?? preference;
      return PREFERENCES.includes(stored) ? (stored as ColorSchemePreference) : "system";
    },
    storeColorScheme(scheme) {
      preference = scheme;
      module?.storeColorScheme(scheme);
    },
    setAppearance: (scheme) => Appearance.setColorScheme(scheme),
    colorScheme: () => Appearance.getColorScheme(),
    subscribe(onChange) {
      const subscription = Appearance.addOnColorSchemeChangedListener(() => onChange());
      // A wallpaper change that moves Android's dynamic palette happens while the app is away.
      const window = primaryWindow();
      const foreground =
        window === undefined
          ? () => {}
          : subscribeAppState(window, (state) => {
              if (state === "active") onChange();
            });
      return () => {
        subscription.remove();
        foreground();
      };
    },
    applyControlTheme: (primary, dynamic, dark) =>
      typeof module?.applyControlTheme === "function"
        ? module.applyControlTheme(processColor(primary), dynamic, dark)
        : [],
    isCssColor(value) {
      try {
        processColor(value);
        return true;
      } catch {
        return false;
      }
    },
  };
}

let systemModule: RouterTheme | null | undefined;
const systemCache = new Map<string, number[] | undefined>();

function nativeTheme(): RouterTheme | undefined {
  if (systemModule === undefined) systemModule = loadHybrid<RouterTheme>("RouterTheme") ?? null;
  return systemModule ?? undefined;
}

/**
 * System colours by name in a scheme, read once per scheme from nitro-router's native module:
 * `UIColor` names on iOS. Undefined without the native module or for a name it does not know.
 */
export function nativeSystemColors(names: readonly string[], dark: boolean): number[] | undefined {
  const key = `${dark ? "dark" : "light"}:${names.join(",")}`;
  if (!systemCache.has(key)) {
    const module = nativeTheme();
    const colors =
      typeof module?.systemColors === "function" ? module.systemColors([...names], dark, false) : undefined;
    systemCache.set(key, colors === undefined || colors.some((color) => color < 0) ? undefined : colors);
  }
  return systemCache.get(key);
}

/**
 * Android's control palette for an app without a theme, the Activity's own Material scheme, in
 * `CONTROL_ROLES` order. Undefined without the native module.
 */
export function nativeControlPalette(dark: boolean): number[] | undefined {
  const key = `palette:${dark ? "dark" : "light"}`;
  if (!systemCache.has(key)) {
    const module = nativeTheme();
    const roles =
      typeof module?.applyControlTheme === "function" ? module.applyControlTheme(-1, false, dark) : undefined;
    systemCache.set(key, roles !== undefined && roles.length > 0 ? roles : undefined);
  }
  return systemCache.get(key);
}
