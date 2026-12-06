import type { Register } from "../router/register";

/**
 * A theme colour: a CSS colour or 0xRRGGBBAA number, a system colour name, or a value per
 * platform. A system colour is a `UIColor` name on iOS, such as `systemBlue` or
 * `systemBackground`, and a Material colour role on Android, such as `primary` or `surface`.
 */
export type ThemeColorValue = string | number | { ios?: string | number; android?: string | number };

/** The colours a scheme defines, named as in React Navigation's theme. */
export interface ThemeColors<TValue = ThemeColorValue> {
  primary: TValue;
  background: TValue;
  card: TValue;
  text: TValue;
  border: TValue;
  notification: TValue;
  /**
   * Text that matters less, such as a row's subtitle or a caption. Defaults to the platform's own:
   * `secondaryLabel` on iOS and Material's `onSurfaceVariant` on Android.
   */
  secondaryText?: TValue;
}

/** What `defineTheme` takes. */
export interface ThemeDefinition<TTokens = {}> {
  light: ThemeColors;
  dark: ThemeColors;
  android?: {
    /** Takes the colours from the system's dynamic palette on Android 12 and later. */
    dynamicColor?: boolean;
    // framework-bars — begin
    /**
     * With `dynamicColor`, the Material seed used where the system has no dynamic palette, before
     * Android 12, so the app still shows its own tonal palette there instead of Material's baseline.
     */
    fallbackSeed?: ThemeColorValue;
    // framework-bars — end
  };
  /** App values typed through the theme, such as spacing and radii. */
  tokens?: TTokens;
}

/**
 * Defines the app's theme in `src/theme.ts`, as its default export. The generated route tree
 * registers it, so `useTheme().tokens` is typed with no `declare module`.
 */
export function defineTheme<TTokens = {}>(theme: ThemeDefinition<TTokens>): ThemeDefinition<TTokens> {
  return theme;
}

/** The app's registered theme definition, or one with no tokens. */
export type RegisteredTheme = Register extends { theme: infer TTheme } ? TTheme : ThemeDefinition;

/** The registered theme's tokens. */
export type ThemeTokens = RegisteredTheme extends { tokens?: infer TTokens } ? NonNullable<TTokens> : {};

/** The colour scheme the app shows. */
export type ColorScheme = "light" | "dark";

/** The colour scheme choice: one of the schemes, or `system` to follow the device. */
export type ColorSchemePreference = ColorScheme | "system";

/** A colour as native views take it. */
export type ResolvedColor = string | number;

/** The theme as components and route option functions see it. */
export interface Theme {
  /** The current scheme's colours, resolved for this platform. */
  colors: Required<ThemeColors<ResolvedColor>>;
  tokens: ThemeTokens;
  /** The scheme the app shows now. */
  colorScheme: ColorScheme;
}
