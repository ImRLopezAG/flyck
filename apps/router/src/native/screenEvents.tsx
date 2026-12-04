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
import type { AnyNitroRouter } from "../router/createRouter";
import { useRouter } from "../router/hooks";

/** The native screen a component renders in. */
interface Screen {
  nativeKey: string;
  /** Registers a `usePreventRemove` call; returns a function that removes it. */
  register(handler: PreventHandler): () => void;
}

interface PreventHandler {
  prevent: boolean;
  onPreventRemove: (data: { action: object }) => void;
}

export const ScreenContext = createContext<Screen | null>(null);

function useScreen(hook: string) {
  const screen = useContext(ScreenContext);
  if (screen === null) throw new Error(`${hook} must be used inside a nitro-router screen.`);
  return screen;
}

/** Whether the screen rendering the component is a visible top screen. */
export function useIsFocused(): boolean {
  const router = useRouter() as AnyNitroRouter;
  const { nativeKey } = useScreen("useIsFocused");
  // Read the value from the hook's return value: React Compiler caches other reads.
  return useSyncExternalStore(router.outlets.subscribe, () => router.isFocused(nativeKey));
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
 * swipe, Android Back or a sheet swipe, and each attempt calls `onPreventRemove`. It needs the
 * router's `navigationFixes`; without them it warns once in development and does not block.
 */
export function usePreventRemove(prevent: boolean, onPreventRemove: (data: { action: object }) => void): void {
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
  const router = useRouter();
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

let warned = false;

/**
 * A screen's removal prevention: its route's `onBeforeRemove` and its components'
 * `usePreventRemove`. With `navigationFixes`, native removal asks them first; a router `back`
 * out of the screen asks them through a history blocker.
 */
export function useScreenPrevention(options: {
  router: AnyNitroRouter;
  nativeKey: string;
  leaf: AnyRouteMatch | undefined;
  dispatch: (action: object) => void;
  nativePreventRemove: NativePreventRemove;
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
      | { onBeforeRemove?: (event: { preventDefault: () => void }) => void }
      | undefined
  )?.onBeforeRemove;
  const wantsPrevention = onBeforeRemove !== undefined || handlers.some((handler) => handler.prevent);
  const enabled = router.navigationFixes;
  if (wantsPrevention && !enabled && !warned && process.env.NODE_ENV !== "production") {
    warned = true;
    console.warn(
      "nitro-router: onBeforeRemove and usePreventRemove do not block removal without the router's " +
        "navigationFixes option, which needs the #933 fix in nitro-ui-navigation.",
    );
  }
  /** Asks the screen's handlers; returns whether one of them cancelled the removal. */
  const cancelled = (action: object) => {
    let prevented = false;
    onBeforeRemove?.({ preventDefault: () => (prevented = true) });
    for (const handler of handlers) {
      if (!handler.prevent) continue;
      handler.onPreventRemove({ action });
      prevented = true;
    }
    return prevented;
  };
  const latest = useRef(cancelled);
  latest.current = cancelled;
  nativePreventRemove(enabled && wantsPrevention, ({ data }) => {
    // The router already decided; its pop goes through. A user's attempt asks the handlers.
    if (routerDispatching || !latest.current(data.action)) queueMicrotask(() => dispatch(data.action));
  });
  const focused = useSyncExternalStore(router.outlets.subscribe, () => router.isFocused(nativeKey));
  useEffect(() => {
    if (!enabled || !wantsPrevention || !focused) return undefined;
    return router.history.block({
      blockerFn: ({ action }) => (action === "BACK" || action === "GO") && latest.current({ type: action }),
      enableBeforeUnload: false,
    });
  }, [router, enabled, wantsPrevention, focused]);
  return screen;
}
