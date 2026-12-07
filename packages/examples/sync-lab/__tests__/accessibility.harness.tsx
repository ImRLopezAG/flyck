import "@flyck/devtools/register";
// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import { describe, expect, it } from "nitro-ui-harness";
import { Platform } from "nitro-ui-core";
import { accessibilityHost, getAccessibility, renderedFontSize } from "flyck/internal";

// The accessibility module against the real platform: the settings read live from the native
// module, and the font scale cap applies to the scale the system reports.

const platform = Platform.OS as "ios" | "android";

describe("accessibility", () => {
  it("the native module is present and reports every setting as the right type", () => {
    expect(accessibilityHost()).toBeDefined();
    const state = getAccessibility();
    expect(typeof state.screenReader).toBe("boolean");
    expect(typeof state.reduceMotion).toBe("boolean");
    expect(typeof state.boldText).toBe("boolean");
    expect(state.fontScale).toBeGreaterThan(0);
  });

  it("a simulator or emulator at the default size has no screen reader and a font scale of 1", () => {
    const state = getAccessibility();
    expect(state.screenReader).toBe(false);
    expect(state.fontScale).toBeCloseTo(1, 1);
  });

  it("moving focus with no screen reader running does nothing and does not throw", () => {
    expect(() => accessibilityHost()!.moveFocus("header", "Title", false)).not.toThrow();
  });

  it("maxFontScale 1.6 caps text at 1.6 times its size, whatever the system scale", () => {
    const state = getAccessibility();
    // The size the platform ends up drawing: Android multiplies by the system scale itself.
    const drawn = (scale: number) => {
      const given = renderedFontSize(20, { scale, max: 1.6, platform });
      return platform === "android" ? given * scale : given;
    };
    expect(drawn(2.4)).toBeCloseTo(32);
    expect(drawn(state.fontScale)).toBeCloseTo(20 * Math.min(state.fontScale, 1.6));
  });
});
