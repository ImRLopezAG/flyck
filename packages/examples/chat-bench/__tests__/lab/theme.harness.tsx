import "@flyck/devtools/register";
// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { Appearance } from "nitro-ui-renderer";
import { Platform } from "nitro-ui-core";
import { setColorScheme } from "flyck";
import { createNativeThemeHost, getTheme, registerTheme } from "flyck/internal";
import theme from "./fixtures/labTheme";

// The app theme against the real platform: system colour names resolve natively per platform,
// and the colour scheme choice drives Nitro UI's Appearance and is kept for the next launch.

const platform = Platform.OS as "ios" | "android";

describe("theme", () => {
  it("a per-platform primary resolves to systemBlue on iOS and the app's green seed on Android", () => {
    registerTheme(theme, platform, createNativeThemeHost());
    const light = getTheme("light")!.colors;
    const dark = getTheme("dark")!.colors;
    if (platform === "ios") {
      // iOS 26's systemBlue: #0088FF in light mode, #0091FF in dark mode.
      expect(light.primary).toBe(0x0088ffff);
      expect(dark.primary).toBe(0x0091ffff);
    } else {
      // The lab's Android primary is a literal colour, the same in both schemes.
      expect(light.primary).toBe("#2E7D32");
      expect(dark.primary).toBe("#2E7D32");
    }
    expect(light.background).not.toBe(dark.background);
  });

  it("setColorScheme('dark') switches the app and is kept for the next launch; 'system' follows the OS again", async () => {
    const host = createNativeThemeHost();
    registerTheme(theme, platform, host);
    setColorScheme("dark");
    await waitFor(() => expect(Appearance.getColorScheme()).toBe("dark"), { timeout: 3000 });
    expect(host.storedColorScheme()).toBe("dark");
    expect(getTheme()!.colorScheme).toBe("dark");
    // A relaunch registers the theme again, which applies the stored choice.
    Appearance.setColorScheme("light");
    registerTheme(theme, platform, createNativeThemeHost());
    await waitFor(() => expect(Appearance.getColorScheme()).toBe("dark"), { timeout: 3000 });
    setColorScheme("system");
    expect(host.storedColorScheme()).toBe("system");
  });

  it("Android dynamicColor takes every colour from the system palette", () => {
    if (platform !== "android") return;
    registerTheme({ ...theme, android: { dynamicColor: true } }, platform, createNativeThemeHost());
    const colors = getTheme("light")!.colors;
    for (const value of Object.values(colors)) expect(typeof value).toBe("number");
    registerTheme(theme, platform, createNativeThemeHost());
  });
});
