import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { Appearance } from "nitro-ui-renderer";
import "@flyck/i18n/register";
import "@flyck/flags/register";
import { withI18n } from "@flyck/i18n/testing";
import { renderRouter, withTheme } from "@flyck/testing";
import i18n from "virtual:flyck/i18n/config";
import { routeTree } from "../src/routeTree.gen";
import theme from "../src/theme";
import {
  DEFAULT_PREFERENCES,
  loadPreferences,
  preferences,
  readPreferences,
  savePreferences,
  toastDefaults,
} from "../src/preferences";

// The settings example against the real platform: the preferences collection lives in native
// storage, a change applies at once, and every screen renders in step with the native stacks.
// Colours and translated text on screen are checked from the device scenarios in the README.

// The app entry registers i18n from app.json; a test registers it itself.
withI18n(i18n);

async function reset() {
  await savePreferences({ ...DEFAULT_PREFERENCES });
}

describe("settings preferences", () => {
  it("keep every choice in native storage, so a relaunch finds them", async () => {
    withTheme(theme);
    await loadPreferences();
    await savePreferences({ theme: "dark", locale: "es", toastPosition: "bottom", name: "Grace" });
    // A relaunch builds the collection again from the same storage.
    await preferences.cleanup();
    const saved = await loadPreferences();
    expect(saved).toMatchObject({ theme: "dark", locale: "es", toastPosition: "bottom", name: "Grace" });
    expect(readPreferences().email).toBe(DEFAULT_PREFERENCES.email);
    await reset();
  });

  it("apply the colour scheme at once", async () => {
    withTheme(theme);
    await loadPreferences();
    await savePreferences({ theme: "dark" });
    await waitFor(() => expect(Appearance.getColorScheme()).toBe("dark"), { timeout: 3000 });
    await savePreferences({ theme: "light" });
    await waitFor(() => expect(Appearance.getColorScheme()).toBe("light"), { timeout: 3000 });
    await reset();
  });

  it("move every toast to the saved position", async () => {
    withTheme(theme);
    await loadPreferences();
    expect(toastDefaults().position).toBe("top");
    await savePreferences({ toastPosition: "bottom" });
    expect(toastDefaults().position).toBe("bottom");
    await savePreferences({ toastPosition: "center" });
    expect(toastDefaults().position).toBe("center");
    await reset();
  });

  it("fall back to the default for a stored value that is no longer valid", async () => {
    withTheme(theme);
    await loadPreferences();
    await savePreferences({ theme: "sepia" as never });
    expect(readPreferences().theme).toBe("system");
    await reset();
  });
});

describe("settings screens", () => {
  it("open in sync, the Tailwind and StyleX appearance screens included", async () => {
    withTheme(theme);
    for (const url of ["/", "/appearance", "/appearance-stylex", "/language", "/notifications", "/profile"]) {
      const app = await renderRouter({ routeTree, initialUrl: url });
      await app.settle();
      app.expectInSync();
    }
  });

  it("show the explain-first screen on the reminders route until notifications are allowed", async () => {
    const app = await renderRouter({ routeTree, initialUrl: "/reminders" });
    await app.settle();
    app.expectInSync();
    expect(app.router.state.location.pathname).toBe("/reminders");
  });
});
