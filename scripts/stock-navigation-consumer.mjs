// Run with Bun from a consumer that installed the packed Flyck package and its stock peers.
// Keep the actual navigation module. Only the device bindings need stand-ins in a JS process.
import assert from "node:assert/strict";
import { dirname } from "node:path";
import { mock } from "bun:test";

const kit = Bun.resolveSync("flyck/kit", process.cwd());
const peer = (name) => Bun.resolveSync(name, dirname(kit));
globalThis.NitroModulesProxy = {
  version: (await Bun.file(peer("nitro-core/package.json")).json()).version,
  getHybridClass: () => class {},
};
await mock.module(peer("nitro-ui-core"), () => ({ Platform: { OS: "ios" } }));
await mock.module(peer("nitro-ui-renderer"), () => ({
  registerView() {},
  viewPropsSetters: {},
  ViewControllerContext: {},
  useRootContext() {},
  Keyboard: {},
  View() {},
  Text() {},
  TapGestureRecognizer() {},
  LongPressGestureRecognizer() {},
  useKeyboardInset() {},
  useColorScheme() {},
  processColor() {},
  Appearance: {},
  AnimationCurve: {},
}));

const { inMatchScope, provideNitroModule } = await import(kit);
const navigation = await import(peer("nitro-ui-navigation"));
assert.equal("tapTab" in navigation, false, "Expected stock Nitro UI 0.6.0");
provideNitroModule("nitro-ui-navigation", navigation);
assert.deepEqual(
  inMatchScope({ presentation: "fullScreen", headerTitle: "Inbox", tabBarBadge: true, tabHidden: true }, {}),
  { presentation: "modal", title: "Inbox", tabBarBadge: "" },
);
