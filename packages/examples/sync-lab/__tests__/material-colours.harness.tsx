import { describe, expect, it } from "nitro-ui-harness";
import { Platform } from "nitro-ui-core";
import { NitroModules } from "nitro-core";

// The Activity theme carries the Material colours setup generates from the theme's green primary,
// so widgets themed only by XML (pickers, dialogs) match the controls seeded at runtime.

interface ThemeModule {
  applyControlTheme(primary: number, dynamic: boolean, dark: boolean): number[];
  systemColors(names: string[], dark: boolean, dynamic: boolean): number[];
}

const GREEN = 0x2e7d32ff;
const theme = () => new (NitroModules.getHybridClass("nitrorouter.RouterTheme") as new () => ThemeModule)();

describe("material colours", () => {
  it("the app theme's roles are the scheme seeded from the green primary, not Material's baseline", () => {
    if (Platform.OS !== "android") return;
    const module = theme();
    for (const dark of [false, true]) {
      module.applyControlTheme(GREEN, false, dark);
      const [primary, tertiaryContainer] = module.systemColors(["primary", "tertiaryContainer"], dark, false);
      // Generated and runtime colours for #2E7D32, as the device dump recorded them.
      expect(primary).toBe(dark ? 0x88d982ff : 0x0d631bff);
      expect(primary).not.toBe(dark ? 0xd0bcffff : 0x6750a4ff);
      expect(tertiaryContainer).not.toBe(-1);
    }
  });
});
