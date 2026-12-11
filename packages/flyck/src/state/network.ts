import { createStore } from "@tanstack/store";
import { useSelector } from "../router/useSelector";
import type { NetworkInfo } from "../specs/NetworkMonitor.nitro";
import { loadHybrid } from "../native/hybrid";
import type { NetworkMonitor } from "../specs/NetworkMonitor.nitro";

/** The network the device uses now, as the operating system reports it. */
export type NetworkState = Pick<NetworkInfo, "isConnected" | "isExpensive"> & {
  type: "wifi" | "cellular" | "ethernet" | "other" | "none";
};

/** Until the system reports otherwise the device counts as online, as a window counts as active. */
const INITIAL: NetworkState = { isConnected: true, type: "other", isExpensive: false };

/** The network state as a store, for `useSelector` from `flyck/store` and derived stores (`createStore(() => …)`). */
export const networkStore = createStore<NetworkState>(INITIAL);
let current: NetworkState = INITIAL;
const listeners = new Set<(state: NetworkState, previous: NetworkState) => void>();

const identity = <T>(value: T) => value;

/** The latest network state, read outside React. */
export const networkState = () => current;

/** Records the network state and tells listeners, only when it changed. */
export function reportNetwork(next: NetworkState) {
  const previous = current;
  if (
    previous.isConnected === next.isConnected &&
    previous.type === next.type &&
    previous.isExpensive === next.isExpensive
  ) {
    return;
  }
  current = { isConnected: next.isConnected, type: next.type, isExpensive: next.isExpensive };
  networkStore.setState(() => current);
  // A copy, so a listener that unsubscribes does not skip the next one.
  for (const listener of Array.from(listeners)) {
    try {
      listener(current, previous);
    } catch (error) {
      console.error("flyck: a network listener threw.", error);
    }
  }
}

/** Calls `listener` on each change of the network state. Returns a function that stops it. */
export function subscribeNetwork(listener: (state: NetworkState, previous: NetworkState) => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Forgets the network state and its listeners; for tests. */
export function resetNetwork() {
  current = INITIAL;
  networkStore.setState(() => INITIAL);
  listeners.clear();
}

/**
 * The device's network: `isConnected`, the connection `type` and whether it is metered
 * (`isExpensive`). Drives TanStack Query's `onlineManager` when the router has a `queryClient`.
 */
export function useNetwork(): NetworkState {
  return useSelector(networkStore, identity);
}

/**
 * Forwards the system's network changes to `useNetwork` and the router. Without the native
 * module, as in an app whose native project was not prepared since flyck was added, the
 * device stays online.
 */
export function createNativeNetwork(): NetworkMonitor | undefined {
  const module = loadHybrid<NetworkMonitor>("NetworkMonitor");
  if (module === undefined) return undefined;
  reportNetwork(module.getState());
  module.addListener((info) => reportNetwork(info));
  return module;
}

/** The part of TanStack Query's `onlineManager` the router drives. */
export interface QueryOnlineManager {
  setEventListener(setup: (setOnline: (online: boolean) => void) => (() => void) | undefined): void;
}

let manager: QueryOnlineManager | undefined;

/**
 * Installs TanStack Query's `onlineManager`, which flyck/entry does when the app can
 * resolve `@tanstack/query-core`, so the router does not depend on it.
 */
export function setQueryOnlineManager(onlineManager: QueryOnlineManager | undefined) {
  manager = onlineManager;
}

type ConnectOfflineMutations = (client: unknown) => () => void;

let offlineMutations: ConnectOfflineMutations | undefined;

/**
 * Installs the offline mutation queue the router connects to its `queryClient`. flyck/entry does
 * this when the app can resolve `@tanstack/query-core`, so the router doesn't import the queue.
 */
export function setQueryOfflineMutations(connect: ConnectOfflineMutations | undefined) {
  offlineMutations = connect;
}

/** Connects the installed offline mutation queue to `client`; does nothing without one. */
export function connectQueryOfflineMutations(client: unknown): () => void {
  return offlineMutations?.(client) ?? (() => {});
}

/**
 * Makes TanStack Query see the app as online while the device is connected, so queries and
 * mutations pause offline and resume when the network returns. Does nothing without a
 * `queryClient` in the router context or without `@tanstack/query-core`.
 */
export function connectQueryOnline(context: unknown) {
  if (manager === undefined || (context as { queryClient?: unknown } | undefined)?.queryClient === undefined) return;
  manager.setEventListener((setOnline) => {
    // Query counts as online until told otherwise; saying so again would refetch everything.
    if (!current.isConnected) setOnline(false);
    return subscribeNetwork((state) => setOnline(state.isConnected));
  });
}
