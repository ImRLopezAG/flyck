import type { NavigationState } from "../specs/NavigationState.nitro";
import type { NavigationStateStore } from "./snapshot";
import { loadHybrid } from "../native/hybrid";

/**
 * nitro-router's native snapshot store, which `NitroRouterSceneDelegate` and `NitroRouterActivity`
 * hand to the system. Without it, as in an app whose native project was not prepared since
 * nitro-router was added, nothing is restored.
 */
export function createNativeNavigationState(): NavigationStateStore | undefined {
  const module = loadHybrid<NavigationState>("NavigationState");
  if (module === undefined) return undefined;
  return {
    save: (windowId, snapshot) => module.save(windowId, snapshot),
    takeRestored: (windowId) => module.takeRestored(windowId),
  };
}
