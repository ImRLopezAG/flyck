import "../../test/register";
import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { defineTheme, type ColorScheme, type ColorSchemePreference } from "./defineTheme";
import {
  controlPalette,
  getColorSchemePreference,
  getTheme,
  registerTheme,
  setColorScheme,
  subscribeTheme,
  syncControlTheme,
  type ThemeHost,
} from "./useTheme";

const SYSTEM: Record<string, [number, number]> = {
  systemBlue: [0x007affff, 0x0a84ffff],
  systemBackground: [0xffffffff, 0x000000ff],
  primary: [0x6750a4ff, 0xd0bcffff],
  surface: [0xfffbfeff, 0x1c1b1fff],
};

function fakeHost(stored: ColorSchemePreference = "system") {
  const calls = { appearance: [] as string[], stored: [] as string[], dynamic: [] as boolean[] };
  let scheme: ColorScheme = "light";
  const host: ThemeHost = {
    systemColors(names, dark, dynamic) {
      calls.dynamic.push(dynamic);
      return names.map((name) => SYSTEM[name]?.[dark ? 1 : 0] ?? (dynamic ? 0x123456ff : -1));
    },
    storedColorScheme: () => stored,
    storeColorScheme: (value) => {
      stored = value;
      calls.stored.push(value);
    },
    setAppearance(value) {
      calls.appearance.push(value);
      scheme = value === "auto" ? "light" : value;
    },
    colorScheme: () => scheme,
    subscribe: () => () => {},
    isCssColor: (value) => value.startsWith("#"),
  };
  return { host, calls };
}

const colors = {
  primary: { ios: "systemBlue", android: "primary" },
  background: { ios: "systemBackground", android: "surface" },
  card: "#f2f2f7",
  text: "#000000",
  border: "#c6c6c8",
  notification: "#ff3b30",
};
const theme = defineTheme({ light: colors, dark: { ...colors, card: "#1c1c1e" }, tokens: { spacing: { md: 12 } } });

afterEach(() => registerTheme(undefined, "ios", fakeHost().host));

describe("theme", () => {
  test("a per-platform colour resolves to each platform's system colour", () => {
    registerTheme(theme, "ios", fakeHost().host);
    expect(getTheme("light")!.colors.primary).toBe(0x007affff);
    expect(getTheme("dark")!.colors.primary).toBe(0x0a84ffff);
    registerTheme(theme, "android", fakeHost().host);
    expect(getTheme("light")!.colors.primary).toBe(0x6750a4ff);
    expect(getTheme("dark")!.colors.background).toBe(0x1c1b1fff);
  });

  test("CSS colours stay as written and tokens pass through", () => {
    registerTheme(theme, "ios", fakeHost().host);
    expect(getTheme("dark")!.colors.card).toBe("#1c1c1e");
    expect(getTheme("light")!.tokens).toEqual({ spacing: { md: 12 } });
  });

  test("an unknown system colour names the colour", () => {
    registerTheme(defineTheme({ light: { ...colors, primary: "systemNope" }, dark: colors }), "ios", fakeHost().host);
    expect(() => getTheme("light")).toThrow('"systemNope" is not a ios system colour.');
  });

  test("a missing native module falls back to the JS palette with a development warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { host } = fakeHost();
    registerTheme(theme, "ios", { ...host, systemColorsAvailable: () => false });
    const light = getTheme("light")!;
    expect(typeof light.colors.primary).toBe("string");
    expect(light.colors.card).toBe("#f2f2f7");
    expect(typeof getTheme("dark")!.colors.background).toBe("string");
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toContain("native module is missing");
    warn.mockRestore();
  });

  test("an Android dynamic palette is read again after the host reports a change", () => {
    let palette = 0x111111ff;
    let notify = () => {};
    const { host } = fakeHost();
    registerTheme({ ...theme, android: { dynamicColor: true } }, "android", {
      ...host,
      systemColors: (names) => names.map(() => palette),
      subscribe(onChange) {
        notify = onChange;
        return () => {};
      },
    });
    const stop = subscribeTheme(() => {});
    expect(getTheme("light")!.colors.card).toBe(0x111111ff);
    palette = 0x222222ff;
    expect(getTheme("light")!.colors.card).toBe(0x111111ff);
    notify();
    expect(getTheme("light")!.colors.card).toBe(0x222222ff);
    stop();
  });

  test("consumers share one host subscription and an unchanged palette keeps its theme object", () => {
    let notify = () => {};
    let subscriptions = 0;
    const { host } = fakeHost();
    registerTheme({ ...theme, android: { dynamicColor: true } }, "android", {
      ...host,
      systemColors: (names) => names.map(() => 0x111111ff),
      subscribe(onChange) {
        subscriptions++;
        notify = onChange;
        return () => {};
      },
    });
    const a = vi.fn();
    const b = vi.fn();
    const stopA = subscribeTheme(a);
    const stopB = subscribeTheme(b);
    expect(subscriptions).toBe(1);
    const before = getTheme("light");
    notify();
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    expect(getTheme("light")).toBe(before);
    stopA();
    stopB();
  });

  test("setColorScheme stores the choice and drives the Appearance override; system follows the OS", () => {
    const { host, calls } = fakeHost();
    registerTheme(theme, "ios", host);
    setColorScheme("dark");
    expect(getTheme()!.colorScheme).toBe("dark");
    setColorScheme("system");
    expect(calls.stored).toEqual(["dark", "system"]);
    expect(calls.appearance).toEqual(["dark", "auto"]);
  });

  test("getColorSchemePreference reads the stored choice, after a relaunch and after a switch", () => {
    const { host } = fakeHost("dark");
    registerTheme(theme, "ios", host);
    expect(getColorSchemePreference()).toBe("dark");
    setColorScheme("system");
    expect(getColorSchemePreference()).toBe("system");
  });

  test("a stored choice applies when the theme registers, as on a relaunch", () => {
    const { host, calls } = fakeHost("dark");
    registerTheme(theme, "ios", host);
    expect(calls.appearance).toEqual(["dark"]);
    expect(getTheme()!.colorScheme).toBe("dark");
  });

  test("Android dynamicColor takes every colour from the system's dynamic palette", () => {
    const { host, calls } = fakeHost();
    registerTheme({ ...theme, android: { dynamicColor: true } }, "android", host);
    expect(getTheme("light")!.colors.card).toBe(0x123456ff);
    expect(calls.dynamic).toEqual([true]);
    registerTheme({ ...theme, android: { dynamicColor: true } }, "ios", host);
    expect(getTheme("light")!.colors.card).toBe("#f2f2f7");
  });
});

describe("theme in screen options", async () => {
  const { themeScreenOptions, layoutScreenOptions, routeScreen } = await import("../native/screenOptions");

  test("Android's tab bar seeds Material 3 roles from the primary instead of tinting with it", async () => {
    const { Platform } = await import("nitro-ui-core");
    registerTheme(theme, "android", fakeHost().host);
    Platform.OS = "android";
    try {
      const options = themeScreenOptions();
      expect(options.tabBarSeedColor).toBe(getTheme("light")!.colors.primary);
      expect(options).not.toHaveProperty("tabBarActiveTintColor");
      expect(options).not.toHaveProperty("tabBarBackgroundColor");
    } finally {
      Platform.OS = "ios";
    }
  });

  test("Android dynamic colour sends no seed, so the bar takes the wallpaper's roles", async () => {
    const { Platform } = await import("nitro-ui-core");
    registerTheme({ ...theme, android: { dynamicColor: true } }, "android", fakeHost().host);
    Platform.OS = "android";
    try {
      expect(themeScreenOptions()).not.toHaveProperty("tabBarSeedColor");
    } finally {
      Platform.OS = "ios";
    }
  });

  test("Android's back arrow and bar actions take the seeded primary the controls show", async () => {
    const { Platform } = await import("nitro-ui-core");
    const { host } = fakeHost();
    registerTheme(theme, "android", { ...host, applyControlTheme: () => [1, 2, 3, 4, 0x386a20ff, 6, 7] });
    Platform.OS = "android";
    try {
      expect(themeScreenOptions().headerTintColor).toBe(0x386a20ff);
    } finally {
      Platform.OS = "ios";
    }
  });

  test("dynamic colour hands native the fallback seed for systems without a wallpaper palette", () => {
    const { host } = fakeHost();
    const applied: [unknown, boolean][] = [];
    registerTheme({ ...theme, android: { dynamicColor: true, fallbackSeed: "#4f6f8f" } }, "android", {
      ...host,
      applyControlTheme(primary, dynamic) {
        applied.push([primary, dynamic]);
        return [];
      },
    });
    getTheme();
    expect(applied.at(-1)).toEqual(["#4f6f8f", true]);
  });

  test("the dark scheme's bar is seeded from the light primary, as the controls are", async () => {
    const { Platform } = await import("nitro-ui-core");
    registerTheme(theme, "android", fakeHost().host);
    Platform.OS = "android";
    try {
      expect(themeScreenOptions(getTheme("dark"))).toMatchObject({
        tabBarSeedColor: getTheme("light")!.colors.primary,
      });
    } finally {
      Platform.OS = "ios";
    }
  });

  test("bars take the scheme's colours, and option functions receive the theme", () => {
    registerTheme(theme, "ios", fakeHost().host);
    expect(themeScreenOptions()).toMatchObject({ headerTintColor: 0x007affff, tabBarActiveTintColor: 0x007affff });
    const routes = {
      layout: {
        options: { screenOptions: ({ theme }: { theme: { colors: { card: unknown } } }) => ({ x: theme.colors.card }) },
      },
      leaf: { options: { screen: ({ theme }: { theme: { colorScheme: string } }) => ({ title: theme.colorScheme }) } },
    } as never;
    expect(layoutScreenOptions(routes, "layout")).toEqual({ x: "#f2f2f7" });
    expect(routeScreen(routes, "leaf")).toEqual({ title: "light" });
  });

  test("the scheme shown gives native controls the theme's primary and returns their palette", () => {
    const { host } = fakeHost();
    const applied: [number, boolean, boolean][] = [];
    registerTheme(
      defineTheme({ light: { ...colors, primary: "#3366ff" }, dark: colors, android: { dynamicColor: false } }),
      "android",
      {
        ...host,
        applyControlTheme(primary, dynamic, dark) {
          applied.push([typeof primary === "number" ? primary : 0x3366ffff, dynamic, dark]);
          return [1, 2, 3, 4, 5, 6, 7];
        },
      },
    );
    // Registering seeds the palette before any role is read; the first sync applies it once more.
    expect(applied).toEqual([[0x3366ffff, false, false]]);
    syncControlTheme();
    syncControlTheme();
    expect(applied).toEqual([
      [0x3366ffff, false, false],
      [0x3366ffff, false, false],
    ]);
    expect(controlPalette()).toEqual({
      surface: 1,
      surfaceContainer: 2,
      onSurface: 3,
      onSurfaceVariant: 4,
      primary: 5,
      outlineVariant: 6,
      surfaceContainerHigh: 7,
    });
    setColorScheme("dark");
    syncControlTheme();
    expect(applied.at(-1)?.[2]).toBe(true);
  });
});
