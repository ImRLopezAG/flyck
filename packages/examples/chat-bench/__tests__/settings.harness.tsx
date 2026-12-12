import "./app";
import { describe, expect, it } from "nitro-ui-harness";
import { renderRouter } from "@flyck/testing";
import { setLocale } from "@flyck/i18n";
import { refreshFlags } from "@flyck/flags";
import { getTranslator } from "flyck/kit";
import { isNotFound } from "@tanstack/router-core";
import { routeTree } from "../src/routeTree.gen";
import { chatFor } from "../src/app/_tabs/chats/modules/helpers/conversation";
import { flushWrites } from "../src/lib/persist";
import { getPreferences, setPreference } from "../src/lib/preferences";

// Settings: every page opens, the controls change stored preferences, the language switches to
// Spanish and back with the native titles following, and the feature flags take local values.

async function open(initialUrl: string) {
  const app = await renderRouter({ routeTree, initialUrl, navigationFixes: true });
  await app.settle();
  return app;
}

/** Whether the router shows the not-found screen, from a route or the root. */
const notFoundShown = (app: Awaited<ReturnType<typeof open>>) =>
  (app.router.state.matches as { status: string; error?: unknown; globalNotFound?: boolean }[]).some(
    (match) => match.status === "notFound" || match.globalNotFound === true || isNotFound(match.error),
  );

describe("settings", () => {
  it("opens every settings page", async () => {
    const app = await open("/settings");
    for (const page of [
      "account",
      "privacy",
      "chats",
      "appearance",
      "notifications",
      "storage",
      "language",
      "parental",
      "developer",
      "help",
      "invite",
    ]) {
      await app.router.navigate({ to: "/settings/$page", params: { page } });
      await app.settle();
      expect(app.router.state.location.pathname).toBe(`/settings/${page}`);
    }
  }, 30_000);

  it("measures messages at the chosen font size", async () => {
    setPreference("fontSize", "large");
    try {
      expect(chatFor("ilya").engine.layout.fontSize).toBe(20);
      setPreference("fontSize", "small");
      expect(chatFor("ilya").engine.layout.fontSize).toBe(15);
    } finally {
      setPreference("fontSize", "medium");
    }
    expect(chatFor("ilya").engine.layout.fontSize).toBe(17);
  });

  it("stores the wallpaper and the read receipts choice", async () => {
    setPreference("wallpaper", "plain");
    setPreference("readReceipts", false);
    await flushWrites();
    expect(getPreferences()).toMatchObject({ wallpaper: "plain", readReceipts: false });
    setPreference("wallpaper", "doodles");
    setPreference("readReceipts", true);
    await flushWrites();
  });

  it("switches the app to Spanish and back", async () => {
    const app = await open("/settings/language");
    try {
      await setLocale("es");
      await app.settle();
      const t = getTranslator();
      expect(t("Language")).toBe("Idioma");
      expect(t("Group · {count, plural, one {# member} other {# members}}", { count: 3 })).toBe("Grupo · 3 miembros");
    } finally {
      await setLocale("en");
      await app.settle();
    }
    expect(getTranslator()("Language")).toBe("Language");
  });

  it("turns a feature flag off locally, which hides the Premium sheet", async () => {
    setPreference("flagOverrides", { premium: false });
    await refreshFlags();
    try {
      const app = await open("/premium");
      expect(notFoundShown(app)).toBe(true);
    } finally {
      setPreference("flagOverrides", {});
      await refreshFlags();
    }
    const app = await open("/premium");
    expect(notFoundShown(app)).toBe(false);
  });
});
