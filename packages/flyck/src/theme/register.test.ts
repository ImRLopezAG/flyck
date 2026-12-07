import { describe, expect, it, vi } from "vite-plus/test";
import { defaultTextColors } from "../../test/stubs/nitro-ui-renderer";
import { extensionRegistry } from "../extensions/registry";
import { defineTheme } from "./defineTheme";
import "./register";
import { provideThemeStyles } from "./styles";
import { getTheme, registerTheme, type ThemeHost } from "./useTheme";

const host: ThemeHost = {
  systemColors: (names) => names.map(() => -1),
  storedColorScheme: () => "system",
  storeColorScheme: () => {},
  setAppearance: () => {},
  colorScheme: () => "light",
  subscribe: () => () => {},
  isCssColor: () => true,
};
// The renderer stand-in has no Appearance, so the native host is replaced.
vi.mock("./native", async (original) => ({ ...(await original<object>()), createNativeThemeHost: () => host }));

const light = {
  primary: "#007aff",
  background: "#ffffff",
  card: "#ffffff",
  text: "#123456",
  border: "#cccccc",
  notification: "#ff3b30",
};
const theme = defineTheme({ light, dark: { ...light, text: "#fedcba" } });

describe("the theme without @flyck/style", () => {
  it("registers the app theme and connects the default text colour, then hands colours to style once it loads", () => {
    const extension = extensionRegistry.extensions().find((entry) => entry.registerKeys?.includes("theme"));
    expect(extension).toBeDefined();
    defaultTextColors.length = 0;
    extension!.bootstrap?.({ theme, platform: "ios" });
    try {
      expect(getTheme()?.colors.text).toBe("#123456");
      expect(defaultTextColors.at(-1)).toBe("#123456");
      // Styling arriving after the theme still gets its colours.
      const setRootVariables = vi.fn();
      provideThemeStyles({ setRootVariables });
      expect(setRootVariables).toHaveBeenCalledWith(
        "flyck:theme",
        expect.objectContaining({ light: expect.objectContaining({ "--color-theme-text": "#123456" }) }),
      );
    } finally {
      registerTheme(undefined, "ios", host);
    }
  });
});
