import type { Theme } from "../theme/defineTheme";
import type { ControlPalette } from "../theme/useTheme";
import type { Translator } from "../i18n/runtime/locale";
import { extensionRegistry } from "./registry";

export const getTheme: typeof import("../theme/useTheme").getTheme = (...args) =>
  extensionRegistry.service<typeof import("../theme/useTheme").getTheme>("getTheme")?.(...args);
export const useOptionalTheme = () => extensionRegistry.service<() => Theme | undefined>("useOptionalTheme")?.();
export const materialSeed = () => extensionRegistry.service<() => string | number | undefined>("materialSeed")?.();
export const controlPalette = () => extensionRegistry.service<() => ControlPalette | undefined>("controlPalette")?.();
const sourceTranslator = Object.assign((source: string) => source, {
  id: (id: string) => id,
  locale: "en",
  setLocale: async () => {},
}) as Translator;
export const getTranslator = () => extensionRegistry.service<() => Translator>("getTranslator")?.() ?? sourceTranslator;
export const useT = () => extensionRegistry.service<() => Translator>("useT")?.() ?? sourceTranslator;

function required<T>(name: string): T {
  const service = extensionRegistry.service<T>(name);
  if (service === undefined) throw new Error(`flyck: ${name} needs the style extension. Run flyck add style.`);
  return service;
}
export type {
  ColorScheme,
  ColorSchemePreference,
  RegisteredTheme,
  ResolvedColor,
  Theme,
  ThemeColors,
  ThemeColorValue,
  ThemeDefinition,
  ThemeTokens,
} from "../theme/defineTheme";
export type { UseThemeResult } from "../theme/useTheme";
export function defineTheme<TTokens = {}>(theme: import("../theme/defineTheme").ThemeDefinition<TTokens>) {
  return theme;
}
export const useTheme: typeof import("../theme/useTheme").useTheme = () =>
  required<typeof import("../theme/useTheme").useTheme>("useTheme")();
export const setColorScheme: typeof import("../theme/useTheme").setColorScheme = (scheme) =>
  required<typeof import("../theme/useTheme").setColorScheme>("setColorScheme")(scheme);
export const getColorSchemePreference: typeof import("../theme/useTheme").getColorSchemePreference = () =>
  extensionRegistry.service<typeof import("../theme/useTheme").getColorSchemePreference>(
    "getColorSchemePreference",
  )?.() ?? "system";
export const registerTheme: typeof import("../theme/useTheme").registerTheme = (...args) =>
  required<typeof import("../theme/useTheme").registerTheme>("registerTheme")(...args);
export const createNativeThemeHost: typeof import("../theme/native").createNativeThemeHost = () =>
  required<typeof import("../theme/native").createNativeThemeHost>("createNativeThemeHost")();
export const connectThemeStyles: typeof import("../theme/styles").connectThemeStyles = (...args) =>
  required<typeof import("../theme/styles").connectThemeStyles>("connectThemeStyles")(...args);
export const themeVariables: typeof import("../theme/styles").themeVariables = () =>
  extensionRegistry.service<typeof import("../theme/styles").themeVariables>("themeVariables")?.();
