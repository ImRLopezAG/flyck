import { useEffect, useRef, useSyncExternalStore } from "react";
import { useIsFocused } from "../native/screenEvents";
import type { AnyNitroRouter } from "../router/createRouter";
import { useRouter } from "../router/hooks";
import type { AppState } from "./appState";

export type { AppState } from "./appState";
export type { AppStateChangeEvent } from "../router/augment";
// offline — begin
export { useNetwork } from "./network";
export type { NetworkState } from "./network";
export { isOfflineError, OfflineError } from "./offline";
export type { OfflineMode } from "./offline";
export {
  cancelOfflineMutation,
  connectOfflineMutations,
  OFFLINE_SCOPE,
  replaceOfflineMutation,
  setMutationStorage,
  useSyncStatus,
} from "./sync";
export type { MutationStorage, SyncStatus } from "./sync";
// offline — end

/** The app state of the window the component renders in: `'active'`, `'inactive'` or `'background'`. */
export function useAppState(): AppState {
  const router = useRouter() as AnyNitroRouter;
  const read = () => router.appState;
  return useSyncExternalStore(router.subscribeAppState, read, read);
}

/** Calls `effect` with the new and previous state each time the window's app state changes. */
export function useAppStateEffect(effect: (state: AppState, previous: AppState) => void): void {
  const router = useRouter() as AnyNitroRouter;
  const latest = useRef(effect);
  latest.current = effect;
  useEffect(
    () => router.subscribe("onAppStateChange", (event) => latest.current(event.state, event.previous)),
    [router],
  );
}

/** Whether the screen is focused and its window active: the user can see and use it. */
export function useScreenActive(): boolean {
  const focused = useIsFocused();
  return useAppState() === "active" && focused;
}
