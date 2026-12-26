import type { AnyRoute, AnyRouteMatch, ParsedLocation } from "@tanstack/router-core";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type EffectCallback,
} from "react";
import type { OutletGoOptions, OutletTreeSnapshot } from "../history/outletHistory";
import type { AnyFlyck } from "../router/createRouter";
import { useRouter } from "../router/hooks";
// capabilities — begin
import { warnUnsupportedCapability } from "../capabilities/gate";
import { resetCapabilityWarnings } from "../capabilities/warn";
// capabilities — end

/** The native screen a component renders in. */
interface Screen {
  nativeKey: string;
  /** Registers a `usePreventRemove` call; returns a function that removes it. */
  register(handler: PreventHandler): () => void;
}

/**
 * A blocked removal attempt. `proceed()` removes the screen after all, unless it is gone, no longer
 * on top, or hidden by another tab or a modal.
 */
export interface PreventRemoveData {
  action: object;
  /**
   * Whether a router `back` or `go` made the attempt, as opposed to the user's back button,
   * swipe or Android Back.
   */
  byRouter: boolean;
  proceed: () => void;
}

interface PreventHandler {
  prevent: boolean;
  onPreventRemove: (data: PreventRemoveData) => void;
}

export const ScreenContext = createContext<Screen | null>(null);

function useScreen(hook: string) {
  const screen = useContext(ScreenContext);
  if (screen === null) throw new Error(`${hook} must be used inside a flyck screen.`);
  return screen;
}

/** Whether the screen rendering the component is a visible top screen. */
export function useIsFocused(): boolean {
  const router = useRouter() as AnyFlyck;
  const { nativeKey } = useScreen("useIsFocused");
  // Read the value from the hook's return value: React Compiler caches other reads.
  const read = () => router.isFocused(nativeKey);
  return useSyncExternalStore(router.outlets.subscribe, read, read);
}

/**
 * Runs `effect` when the screen becomes focused, and its cleanup when it blurs or unmounts.
 * Keep `effect` stable with `useCallback`, as with React Navigation.
 */
export function useFocusEffect(effect: EffectCallback): void {
  const focused = useIsFocused();
  useEffect(() => (focused ? effect() : undefined), [focused, effect]);
}

/**
 * While `prevent` is true, the user cannot remove the screen with the back button, a back
 * swipe, Android Back or a sheet swipe, and each attempt calls `onPreventRemove`. A router `back`
 * or `go` out of the screen is blocked in every app. Native gestures need the nitro-ui-navigation
 * build that exports `usePreventRemove`; without it a native gesture removes the screen, and the
 * hook warns once in development.
 * `data.proceed()` approves an attempt later: it removes the screen the attempt was made on,
 * and does nothing while that screen is gone, no longer on top, or hidden by another tab or a modal.
 */
export function usePreventRemove(prevent: boolean, onPreventRemove: (data: PreventRemoveData) => void): void {
  const screen = useScreen("usePreventRemove");
  const latest = useRef(onPreventRemove);
  latest.current = onPreventRemove;
  useEffect(() => screen.register({ prevent, onPreventRemove: (data) => latest.current(data) }), [screen, prevent]);
}

export interface BlockerArgs {
  current: ParsedLocation;
  next: ParsedLocation;
  action: string;
}

/** Blocks router navigations `shouldBlockFn` returns true for, as TanStack Router's `useBlocker`. */
export function useBlocker(options: {
  shouldBlockFn: (args: BlockerArgs) => boolean | Promise<boolean>;
  disabled?: boolean;
}): void {
  const router = useRouter() as AnyFlyck;
  const latest = useRef(options.shouldBlockFn);
  latest.current = options.shouldBlockFn;
  const disabled = options.disabled === true;
  useEffect(() => {
    if (disabled) return undefined;
    return router.history.block({
      blockerFn: ({ currentLocation, nextLocation, action }) =>
        latest.current({ current: currentLocation as never, next: nextLocation as never, action }),
      enableBeforeUnload: false,
    });
  }, [router, disabled]);
}

/** React Navigation's `usePreventRemove`, as the patched nitro-ui-navigation exports it. */
export type NativePreventRemove = (prevent: boolean, callback: (event: { data: { action: object } }) => void) => void;

let routerDispatching = false;

/** Runs a dispatch the reconciler makes for a router navigation, which prevention lets through. */
export function dispatchFromRouter(dispatch: () => void) {
  routerDispatching = true;
  try {
    dispatch();
  } finally {
    routerDispatching = false;
  }
}

const noNativePrevention: NativePreventRemove = () => {};

/** Resets the one-time warning, for tests. */
export function resetPreventionWarning() {
  resetCapabilityWarnings();
}

/** Whether the screen with `nativeKey` is the committed top entry of its outlet. */
export function isOnTop(snapshot: OutletTreeSnapshot, nativeKey: string) {
  return Object.values(snapshot.outlets).some((entries) => {
    const top = entries.at(-1);
    return top?.nativeKey === nativeKey && top.status === "committed";
  });
}

/**
 * How many screens a back from the top screen `nativeKey` to `href` removes: the screens above
 * the nearest entry showing `href` in that screen's outlet, at least one.
 */
function screensAbove(snapshot: OutletTreeSnapshot, nativeKey: string, href: string) {
  for (const entries of Object.values(snapshot.outlets)) {
    if (entries.at(-1)?.nativeKey !== nativeKey) continue;
    const target = entries.findLastIndex((entry, index) => index < entries.length - 1 && entry.href === href);
    return target === -1 ? 1 : entries.length - 1 - target;
  }
  return 1;
}

/**
 * A screen's removal prevention: its route's `onBeforeRemove` and its components'
 * `usePreventRemove`. Native removal asks them first when nitro-ui-navigation exports
 * `usePreventRemove`; a router `back` out of the screen asks them through a history blocker.
 */
export function useScreenPrevention(options: {
  router: AnyFlyck;
  nativeKey: string;
  leaf: AnyRouteMatch | undefined;
  dispatch: (action: object) => void;
  /** Undefined when nitro-ui-navigation lacks the native prevention support. */
  nativePreventRemove: NativePreventRemove | undefined;
}): Screen {
  const { router, nativeKey, leaf, dispatch, nativePreventRemove } = options;
  const [handlers, setHandlers] = useState<readonly PreventHandler[]>([]);
  const register = useCallback((handler: PreventHandler) => {
    setHandlers((current) => [...current, handler]);
    return () => setHandlers((current) => current.filter((candidate) => candidate !== handler));
  }, []);
  const [screen] = useState<Screen>(() => ({ nativeKey, register }));
  const onBeforeRemove = (
    (router.routesById as Record<string, AnyRoute>)[leaf?.routeId ?? ""]?.options as
      | { onBeforeRemove?: (event: { preventDefault: () => void; proceed: () => void }) => void }
      | undefined
  )?.onBeforeRemove;
  const wantsPrevention = onBeforeRemove !== undefined || handlers.some((handler) => handler.prevent);
  const native = nativePreventRemove !== undefined;
  // capabilities — begin
  // Without native support a router back is still blocked; the back button, swipe and Android Back pop.
  if (wantsPrevention && !native) warnUnsupportedCapability("usePreventRemove");
  // capabilities — end
  /**
   * Asks the screen's handlers; returns whether one of them cancelled the removal. `remove`
   * carries out the removal if a handler approves it later while the screen is still shown on top.
   */
  const cancelled = (action: object, remove: () => void, byRouter: boolean) => {
    let prevented = false;
    let settled = false;
    const proceed = () => {
      // The top screen of a tab that is not selected is on top of its outlet, but not shown.
      if (settled || !isOnTop(router.outlets.snapshot(), nativeKey) || !router.isFocused(nativeKey)) return;
      settled = true;
      remove();
    };
    onBeforeRemove?.({ preventDefault: () => (prevented = true), proceed });
    for (const handler of handlers) {
      if (!handler.prevent) continue;
      handler.onPreventRemove({ action, byRouter, proceed });
      prevented = true;
    }
    return prevented;
  };
  const latest = useRef(cancelled);
  latest.current = cancelled;
  (nativePreventRemove ?? noNativePrevention)(native && wantsPrevention, ({ data }) => {
    // The router already decided; its pop goes through. A user's attempt asks the handlers.
    // The attempt's action skips this screen's prevention when it is dispatched again.
    const remove = () => dispatch(data.action);
    if (routerDispatching || !latest.current(data.action, remove, false)) queueMicrotask(remove);
  });
  const isFocused = () => router.isFocused(nativeKey);
  const focused = useSyncExternalStore(router.outlets.subscribe, isFocused, isFocused);
  useEffect(() => {
    if (!wantsPrevention || !focused) return undefined;
    return router.history.block({
      blockerFn: ({ action, nextLocation }) => {
        if (action !== "BACK" && action !== "GO") return false;
        // Approved later, the attempt removes every screen it would have, this one on top.
        const count = screensAbove(router.outlets.snapshot(), nativeKey, nextLocation.href);
        // It can wait behind another navigation, so it names the screen it may remove.
        const options: OutletGoOptions = { ignoreBlocker: true, leaving: nativeKey };
        return latest.current({ type: action }, () => router.history.go(-count, options), true);
      },
      enableBeforeUnload: false,
    });
  }, [router, wantsPrevention, focused]);
  return screen;
}
