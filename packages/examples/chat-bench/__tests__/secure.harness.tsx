import "./app";
import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { mockScreenSecurity, renderRouter } from "@flyck/testing";
import { routeTree } from "../src/routeTree.gen";
import { setPreference } from "../src/app/preferences";

// Settings › Privacy › Secure screens: blocks capture and hides the app in the switcher on every
// screen while on, through the root's `secure` function.

describe("secure screens", () => {
  it("follows the setting: blocks capture and hides the switcher while on", async () => {
    const security = mockScreenSecurity();
    try {
      const app = await renderRouter({ routeTree, initialUrl: "/chats/maya" });
      await app.settle();
      expect(security.secure).toEqual({ blockCapture: false, hideSwitcher: false });
      setPreference("secureScreens", true);
      await app.router.invalidate();
      await waitFor(() => expect(security.secure).toEqual({ blockCapture: true, hideSwitcher: true }));
      setPreference("secureScreens", false);
      await app.router.invalidate();
      await waitFor(() => expect(security.secure).toEqual({ blockCapture: false, hideSwitcher: false }));
    } finally {
      setPreference("secureScreens", false);
      security.restore();
    }
  });
});
