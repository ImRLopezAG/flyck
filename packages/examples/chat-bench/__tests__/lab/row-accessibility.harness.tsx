// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import { describe, expect, it, render, waitFor } from "nitro-ui-harness";
import { NitroModules } from "nitro-core";
import { Platform } from "nitro-ui-core";
import { Text, View } from "nitro-ui-renderer";
import { useState, type ReactNode } from "react";
import { ContextMenu, SwipeActions } from "@flyck/ui";

// Rows with swipe actions and menus register custom accessibility actions on Android. Mounting
// and unmounting them over and over must leave no bookkeeping behind, or every row stays alive.

type Accessibility = { trackedActionTargets(): number };
const accessibility = () => new (NitroModules.getHybridClass("flyck.RouterAccessibility") as new () => Accessibility)();

// The menu items name no route, so typed `to` targets need no registered router here.
const Menu = ContextMenu as unknown as (props: { items: object[]; children: ReactNode }) => ReactNode;

const control = { show: (_shown: boolean) => {} };

function Rows() {
  const [shown, setShown] = useState(true);
  control.show = setShown;
  if (!shown) return <View />;
  return (
    <View>
      {Array.from({ length: 8 }, (_, index) => (
        <Menu key={index} items={[{ title: "Archive", onPress: () => {} }]}>
          <SwipeActions trailing={[{ title: "Delete", destructive: true, onPress: () => {} }]}>
            <View layout={{ height: 44 }}>
              <Text>{`Row ${index}`}</Text>
            </View>
          </SwipeActions>
        </Menu>
      ))}
    </View>
  );
}

describe("row accessibility actions", () => {
  if (Platform.OS !== "android") {
    it("keeps no bookkeeping on iOS", () => {
      expect(accessibility().trackedActionTargets()).toBe(0);
    });
    return;
  }

  it("rows mounted and unmounted repeatedly leave no accessibility bookkeeping alive", async () => {
    const native = accessibility();
    await render(<Rows />);
    await waitFor(() => expect(native.trackedActionTargets()).toBeGreaterThan(0), { timeout: 5000 });
    for (let round = 0; round < 20; round++) {
      control.show(false);
      await waitFor(() => expect(native.trackedActionTargets()).toBe(0), { timeout: 5000 });
      control.show(true);
      await waitFor(() => expect(native.trackedActionTargets()).toBeGreaterThan(0), { timeout: 5000 });
    }
    control.show(false);
    await waitFor(() => expect(native.trackedActionTargets()).toBe(0), { timeout: 5000 });
    // Every count forces a full collection on the main thread; late in a run, with a large heap,
    // 20 rounds take well over the default 5 s.
  }, 30000);
});
