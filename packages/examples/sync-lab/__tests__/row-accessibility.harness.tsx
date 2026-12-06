import { describe, expect, it, render, waitFor } from "nitro-ui-harness";
import { NitroModules } from "nitro-core";
import { Platform } from "nitro-ui-core";
import { Text, View } from "nitro-ui-renderer";
import { useState } from "react";
import { ContextMenu, SwipeActions } from "nitro-router/ui";

// Rows with swipe actions and menus register custom accessibility actions on Android. Mounting
// and unmounting them over and over must leave no bookkeeping behind, or every row stays alive.

type Accessibility = { trackedActionTargets(): number };
const accessibility = () =>
  new (NitroModules.getHybridClass("nitrorouter.RouterAccessibility") as new () => Accessibility)();

const control = { show: (_shown: boolean) => {} };

function Rows() {
  const [shown, setShown] = useState(true);
  control.show = setShown;
  if (!shown) return <View />;
  return (
    <View>
      {Array.from({ length: 8 }, (_, index) => (
        <ContextMenu key={index} items={[{ title: "Archive", onPress: () => {} }]}>
          <SwipeActions trailing={[{ title: "Delete", destructive: true, onPress: () => {} }]}>
            <View layout={{ height: 44 }}>
              <Text>Row {index}</Text>
            </View>
          </SwipeActions>
        </ContextMenu>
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
  });
});
