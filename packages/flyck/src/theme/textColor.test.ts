import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { defaultTextColors } from "../../test/stubs/nitro-ui-renderer";
import { defineTheme, type ColorScheme } from "./defineTheme";
import { connectDefaultTextColor } from "./textColor";
import { registerTheme, setColorScheme, type ThemeHost } from "./useTheme";

function host() {
  let scheme: ColorScheme = "light";
  const listeners = new Set<() => void>();
  const value: ThemeHost = {
    systemColors: (names) => names.map(() => -1),
    storedColorScheme: () => "system",
    storeColorScheme: () => {},
    setAppearance(next) {
      scheme = next === "auto" ? "light" : next;
      for (const listener of listeners) listener();
    },
    colorScheme: () => scheme,
    subscribe(onChange) {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    isCssColor: () => true,
  };
  return value;
}

const colors = {
  primary: "#007aff",
  background: "#ffffff",
  card: "#ffffff",
  text: "#111111",
  border: "#cccccc",
  notification: "#ff3b30",
};

afterEach(() => registerTheme(undefined, "ios", host()));

describe("default text colour", () => {
  it("a bare Text takes the theme's text colour and follows a scheme switch", () => {
    registerTheme(defineTheme({ light: colors, dark: { ...colors, text: "#eeeeee" } }), "ios", host());
    defaultTextColors.length = 0;
    const stop = connectDefaultTextColor();
    expect(defaultTextColors.at(-1)).toBe("#111111");
    setColorScheme("dark");
    expect(defaultTextColors.at(-1)).toBe("#eeeeee");
    stop();
  });

  it("gives up retrying after a bounded number of attempts", () => {
    vi.useFakeTimers();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    let calls = 0;
    registerTheme(defineTheme({ light: colors, dark: colors }), "ios", {
      ...host(),
      colorScheme: () => {
        calls++;
        throw new Error("no window");
      },
    });
    const stop = connectDefaultTextColor();
    vi.advanceTimersByTime(60_000);
    const settled = calls;
    vi.advanceTimersByTime(60_000);
    expect(calls).toBe(settled);
    expect(error).toHaveBeenCalled();
    stop();
    error.mockRestore();
    vi.useRealTimers();
  });
});
