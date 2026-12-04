import { NitroModules } from "nitro-core";
import type { NavigationState } from "../specs/NavigationState.nitro";
import type { NavigationStateStore } from "./snapshot";

/**
 * nitro-router's native snapshot store, which `NitroRouterSceneDelegate` and `NitroRouterActivity`
 * hand to the system. Without it, as in an app whose native project was not prepared since
 * nitro-router was added, nothing is restored.
 */
export function createNativeNavigationState(): NavigationStateStore | undefined {
  let module: NavigationState;
  try {
    // What nitrogen's generated binding does; importing that CommonJS file would bundle it into dist.
    const NativeNavigationState = NitroModules.getHybridClass(
      "nitrorouter.NavigationState",
    ) as new () => NavigationState;
    module = new NativeNavigationState();
  } catch {
    return undefined;
  }
  return {
    save: (windowId, snapshot) => module.save(windowId, snapshot),
    takeRestored: (windowId) => module.takeRestored(windowId),
  };
}
