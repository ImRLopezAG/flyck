import { Platform } from "nitro-ui-core";
import type { ThemeDefinition } from "../theme/defineTheme";
import { createNativeThemeHost } from "../theme/native";
import { registerTheme } from "../theme/useTheme";

export interface WithThemeOptions {
  /** The platform the theme's per-platform values resolve for. The running platform by default. */
  platform?: "ios" | "android";
}

/**
 * Sets the app's theme up in a test the way the app entry does from `src/theme.ts`, with the
 * native colour scheme and system colours, so `useTheme`, `setColorScheme` and themed screen
 * options work. Returns a function that removes the theme again.
 */
export function withTheme(theme: ThemeDefinition<any>, options: WithThemeOptions = {}): () => void {
  const host = createNativeThemeHost();
  const platform = options.platform ?? (Platform.OS as "ios" | "android");
  registerTheme(theme as ThemeDefinition<unknown>, platform, host);
  return () => registerTheme(undefined, platform, host);
}
