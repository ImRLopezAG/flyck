import type { NavigationState } from "../specs/NavigationState.nitro";
import type { NavigationStateStore } from "./snapshot";
import { loadHybrid } from "../native/hybrid";

/**
 * flyck's native snapshot store, which `FlyckSceneDelegate` and `FlyckActivity`
 * hand to the system. Without it, as in an app whose native project was not prepared since
 * flyck was added, nothing is restored.
 */
export function createNativeNavigationState(): NavigationStateStore | undefined {
  const module = loadHybrid<NavigationState>("NavigationState");
  if (module === undefined) return undefined;
  return {
    save: (windowId, snapshot) => module.save(windowId, snapshot),
    takeRestored: (windowId) => module.takeRestored(windowId),
  };
}
