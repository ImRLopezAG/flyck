import { afterEach, describe, expect, test } from "vite-plus/test";
import type { RootVariables } from "@nitro-router/style";
import { defineTheme, type ColorScheme } from "./defineTheme";
import { connectThemeStyles, themePreamble, themeVariables } from "./styles";
import { registerTheme, type ThemeHost } from "./useTheme";

const SYSTEM: Record<string, [number, number]> = {
  systemBlue: [0x007affff, 0x0a84ffff],
  primary: [0x6750a4ff, 0xd0bcffff],
};

function fakeHost() {
  let palette = 0;
  const listeners = new Set<() => void>();
  const host: ThemeHost = {
    systemColors: (names, dark, dynamic) =>
      names.map((name) => (dynamic ? 0x11111100 + palette : (SYSTEM[name]?.[dark ? 1 : 0] ?? -1))),
    storedColorScheme: () => "system",
    storeColorScheme() {},
    setAppearance() {},
    colorScheme: (): ColorScheme => "light",
    subscribe(onChange) {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    isCssColor: (value) => value.startsWith("#"),
  };
  const wallpaper = () => {
    palette += 1;
    for (const listener of listeners) listener();
  };
  return { host, wallpaper };
}

const theme = defineTheme({
  light: {
    primary: { ios: "systemBlue", android: "primary" },
    background: "#ffffff",
    card: "#f2f2f7",
    text: 0x000000ff,
    border: "#c6c6c8",
    notification: "#ff3b30",
  },
  dark: {
    primary: { ios: "systemBlue", android: "primary" },
    background: "#000000",
    card: "#1c1c1e",
    text: 0xffffffff,
    border: "#38383a",
    notification: "#ff453a",
  },
  android: { dynamicColor: true },
});

afterEach(() => registerTheme(undefined, "ios", fakeHost().host));

describe("theme colours in styles", () => {
  test("the Tailwind preamble defines a theme- colour per theme colour, with fallbacks per scheme", () => {
    const css = themePreamble("tailwind");
    expect(css).toMatch(/@theme\s*\{[^}]*--color-theme-primary:\s*#007aff;/);
    expect(css).toMatch(
      /@media \(prefers-color-scheme: dark\)\s*\{\s*:root\s*\{[^}]*--color-theme-primary:\s*#0a84ff;/,
    );
    for (const name of ["background", "card", "text", "border", "notification"]) {
      expect(css).toContain(`--color-theme-${name}:`);
    }
  });

  test("the StyleX preamble sets the same variables on :root", () => {
    const css = themePreamble("stylex");
    expect(css).not.toContain("@theme");
    expect(css).toMatch(/^:root\s*\{[^}]*--color-theme-card:\s*#f2f2f7;/);
  });

  test("each scheme's resolved colours, system colours included, become root variables", () => {
    registerTheme(theme, "ios", fakeHost().host);
    expect(themeVariables()).toEqual({
      light: {
        "--color-theme-primary": "#007affff",
        "--color-theme-background": "#ffffff",
        "--color-theme-card": "#f2f2f7",
        "--color-theme-text": "#000000ff",
        "--color-theme-border": "#c6c6c8",
        "--color-theme-notification": "#ff3b30",
      },
      dark: expect.objectContaining({ "--color-theme-primary": "#0a84ffff", "--color-theme-text": "#ffffffff" }),
    });
  });

  test("without a theme there are no variables, and the stylesheet's fallbacks stay", () => {
    expect(themeVariables()).toBeUndefined();
  });

  test("an Android dynamic palette change sets the new colours again", () => {
    const { host, wallpaper } = fakeHost();
    registerTheme(theme, "android", host);
    const sets: (RootVariables | undefined)[] = [];
    const stop = connectThemeStyles((_key, variables) => sets.push(variables));
    expect(sets.at(-1)?.light?.["--color-theme-primary"]).toBe("#11111100");
    wallpaper();
    expect(sets.at(-1)?.light?.["--color-theme-primary"]).toBe("#11111101");
    stop();
    wallpaper();
    expect(sets).toHaveLength(2);
  });
});
