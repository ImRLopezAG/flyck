// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import { describe, expect, it, render, waitFor } from "nitro-ui-harness";
import { View } from "nitro-ui-renderer";
import { BottomSheet, Switch } from "@flyck/ui";

// U82's native residuals. The harness cannot tap a dialog or read what a window shows, so these
// cover what it can: an open sheet unmounting without a crash and leaving the screen usable. The
// rest runs by hand on the iOS simulator, an iPad simulator and the Android emulator:
//
// - Alert and ActionSheet with an `onPress` that throws: the promise still resolves with the
//   action, and on Android the app stays up.
// - An iPad action sheet with no cancel action, dismissed by tapping outside: resolves null.
// - A BottomSheet unmounted while open: no sheet stays on screen (Android).
// - Android dynamicColor: after a wallpaper change and returning to the app, the bars take the
//   new palette.

type Native = Record<string, unknown> & { getFrame(): { x: number; y: number; width: number; height: number } };

describe("part-6 residuals", () => {
  it("a BottomSheet unmounted while open leaves the screen usable", async () => {
    const sheet = { current: null as Native | null };
    const rendered = await render(
      <View layout={{ padding: 20 }}>
        <BottomSheet open {...({ ref: sheet } as object)}>
          <Switch value />
        </BottomSheet>
      </View>,
    );
    await waitFor(() => expect(sheet.current?.open).toBe(true), { timeout: 5000 });
    await rendered.unmount();
    const after = { current: null as Native | null };
    await render(
      <View layout={{ padding: 20 }}>
        <Switch value {...({ ref: after } as object)} />
      </View>,
    );
    await waitFor(() => expect(after.current?.getFrame().width ?? 0).toBeGreaterThan(0), { timeout: 5000 });
  });
});
