import { instrumentationOf } from "../router/instrumentation";
import type { AnyRouteMatch } from "@tanstack/router-core";
import * as navigationModule from "nitro-ui-navigation";
// capabilities — begin
import { isCapabilitySupported, provideNitroModule } from "../capabilities";
// capabilities — end
import {
  createSplitNavigator,
  createStackNavigator,
  NavigationContainer,
  useNavigation,
  useRoute,
} from "nitro-ui-navigation";
import {
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { MatchScopeProvider, ScreenMatchRealm } from "../router/context";
import { useRouter } from "../router/hooks";
import { Matches } from "../router/Matches";
import type { AnyFlyck } from "../router/createRouter";
import type { ScreenOptions } from "../router/augment";
import { connectNativeInspector, type NativeInspector } from "../router/instrumentation";
import {
  createReconciler,
  NATIVE_KEY_PARAM,
  nativeKeyOf,
  SCREEN_ROUTE,
  type NativeLayout,
  type NativeState,
  type Reconciler,
} from "./reconciler";
// lifetimes — begin
import { connectNativeLifetimes, watchMount, watchRelease } from "../kit/lifetimes";
// lifetimes — end
import { dispatchFromRouter, ScreenContext, useScreenPrevention, type NativePreventRemove } from "./screenEvents";
import { useOptionalTheme } from "../extensions/presentation";
// i18n — begin
import { useT } from "../extensions/presentation";
// i18n — end
// keyboard — begin
import { KeyboardScreen } from "./KeyboardScreen";
import { createEntryFinder, createOutletEntriesReader, createScreenViewReader, type ScreenView } from "./screenView";
export { findEntry } from "./screenView";
// keyboard — end
import {
  holdScreenKey,
  ScreenOptionsContext,
  screenOptions,
  showsSlotDefault,
  slotDefaultOptions,
} from "./screenOptions";

// capabilities — begin
provideNitroModule("nitro-ui-navigation", navigationModule);
/** Undefined when the installed nitro-ui-navigation can't block a removal natively. */
const nativePreventRemove = isCapabilitySupported("usePreventRemove")
  ? (navigationModule as { usePreventRemove?: NativePreventRemove }).usePreventRemove
  : undefined;
// capabilities — end

// lifetimes — begin
/** Defined by the bundler: true in development, false in release builds. */
declare const __DEV__: boolean;
/** Inlined, so a release bundler folds it and drops the lifetime checks with their module. */
const development = typeof __DEV__ !== "undefined" && __DEV__;
// lifetimes — end

const Stack = createStackNavigator();
const Split = createSplitNavigator();

type Container = { dispatch(action: object): void; getRootState(): NativeState; isReady?(): boolean };

/** Lets the test harness read the root container's native state and send it native actions. */
export interface NativeProbe {
  state?: NativeState | undefined;
  container?: { dispatch(action: object): void } | null;
}

export const NativeProbeContext = createContext<NativeProbe | null>(null);

export function useOutlets() {
  const router = useRouter() as AnyFlyck;
  // Read the snapshot from the hook's return value: React Compiler caches other reads.
  const snapshot = useSyncExternalStore(router.outlets.subscribe, router.outlets.snapshot);
  return { tree: router.outlets, snapshot };
}

/** Subscribes a screen to its own entry, so a navigation re-renders only the screens it changes. */
function useScreenView(nativeKey: string | undefined): ScreenView {
  const router = useRouter() as AnyFlyck;
  const read = useMemo(() => {
    const groups = Object.values(router.navigators).flatMap((info) => (info.kind === "tabs" ? [info.tabs] : []));
    return createScreenViewReader(router.outlets, nativeKey, groups, router.nativeLayout);
  }, [router, nativeKey]);
  return useSyncExternalStore(router.outlets.subscribe, read);
}

/** A native screen renders the matches its history entry committed, from `depth` down. */
/**
 * A modal sits on the root stack, but its matches still include the navigator layouts and tab
 * it was declared under. Its screen renders from below the last of them, so it shows the modal
 * route rather than the tabs again.
 */
function modalDepth(router: AnyFlyck, matches: readonly AnyRouteMatch[], depth: number) {
  const tabs = new Set(Object.values(router.navigators).flatMap((info) => (info.kind === "tabs" ? info.tabs : [])));
  let start = depth;
  matches.forEach((match, index) => {
    if (router.navigators[match.routeId] !== undefined || tabs.has(match.routeId)) start = Math.max(start, index + 1);
  });
  return Math.min(start, matches.length - 1);
}

function EntryScreen({ depth, outlet }: { depth: number; outlet: string }) {
  // Route and layout option functions (`screen`, `screenOptions`, tab badges) read state outside
  // React by contract and re-run whenever this renders, as after router.invalidate(). The React
  // Compiler would memoise their results against unchanged arguments, so this never compiles.
  "use no memo";
  const router = useRouter() as AnyFlyck;
  const route = useRoute();
  const navigation = useNavigation<{ setOptions(options: object): void; dispatch(action: object): void }>();
  const { entry, matches } = useScreenView(nativeKeyOf(route.params));
  const slotDefault = showsSlotDefault(router, outlet, entry);
  const setOptions = useCallback(
    (options: ScreenOptions) => navigation.setOptions(slotDefault ? slotDefaultOptions(options) : options),
    [navigation, slotDefault],
  );
  const nativeKey = nativeKeyOf(route.params) ?? "";
  const dispatch = useCallback((action: object) => navigation.dispatch(action), [navigation]);
  const screen = useScreenPrevention({
    router,
    nativeKey,
    leaf: matches?.at(-1),
    dispatch,
    nativePreventRemove,
  });
  // The screen's bar item handlers and unwritten search text go with it.
  const leafId = matches?.at(-1)?.id;
  useEffect(() => holdScreenKey(leafId), [leafId]);
  // lifetimes — begin
  // In development, observers hear whether an unmounted screen's object, which its hooks and
  // handlers capture, is let go.
  const leafRoute = useRef<string | undefined>(undefined);
  leafRoute.current = matches?.at(-1)?.routeId;
  useEffect(() => {
    if (!development) return undefined;
    watchMount(screen);
    return () => watchRelease("screen", screen, leafRoute.current);
  }, [screen]);
  // lifetimes — end
  const start = matches === undefined ? depth : entry?.modal === true ? modalDepth(router, matches, depth) : depth;
  // Memoized, so a navigator re-render after `useScreenOptions` does not render the route again.
  const content = useMemo(
    () =>
      matches === undefined ? null : (
        <ScreenMatchRealm>
          <MatchScopeProvider value={{ matches }}>
            <Matches matches={matches} depth={start} />
          </MatchScopeProvider>
        </ScreenMatchRealm>
      ),
    [matches, start],
  );
  if (matches === undefined) {
    // A screen whose data was forgotten after a redirect waits for its next load.
    const Pending = (router.options as { defaultPendingComponent?: () => ReactNode }).defaultPendingComponent;
    return entry?.status === "committed" && entry.host !== true && Pending !== undefined ? <Pending /> : null;
  }
  return (
    <ScreenContext.Provider value={screen}>
      <ScreenOptionsContext.Provider value={setOptions}>
        {/* keyboard — begin */}
        <KeyboardScreen router={router} matches={matches}>
          {content}
        </KeyboardScreen>
        {/* keyboard — end */}
      </ScreenOptionsContext.Provider>
    </ScreenContext.Provider>
  );
}

/**
 * One outlet's stack: a native stack whose screens are the outlet's entries. A split shows the
 * first entry as its sidebar and stacks the rest over it as details, on one stack at compact width.
 */
// Memoized: a parent navigator's re-render, as on each layout match change, leaves the stack alone.
export const OutletStack = memo(function OutletStack({
  outlet,
  depth,
  layoutId,
  split = false,
}: {
  outlet: string;
  depth: number;
  /** The navigator layout route whose `screenOptions` this stack's screens take. */
  layoutId?: string;
  split?: boolean;
}) {
  const router = useRouter() as AnyFlyck;
  // Options follow the outlet's entries, so a screen whose matches commit after it mounts, as a
  // tab's first screen on its first selection, gets its route's options. Other outlets' changes
  // don't re-render this stack.
  const readEntries = useMemo(() => createOutletEntriesReader(router.outlets, outlet), [router, outlet]);
  const entries = useSyncExternalStore(router.outlets.subscribe, readEntries);
  const findEntryFor = useMemo(() => createEntryFinder(), [router, outlet]);
  const theme = useOptionalTheme();
  // i18n — begin
  // A locale switch re-renders the stack, so its screens' option functions re-run in the new locale.
  const t = useT();
  // i18n — end
  const [root] = useState(() => router.outlets.snapshot().outlets[outlet]![0]!.nativeKey);
  const component = useMemo(
    () =>
      function Screen() {
        return <EntryScreen depth={depth} outlet={outlet} />;
      },
    [depth, outlet],
  );
  const Navigator = split ? Split : Stack;
  return (
    <Navigator.Navigator>
      <Navigator.Screen
        name={SCREEN_ROUTE}
        component={component}
        initialParams={{ [NATIVE_KEY_PARAM]: root }}
        options={({ route }: { route: { params?: object } }) =>
          screenOptions(
            router,
            outlet,
            layoutId,
            findEntryFor(entries, nativeKeyOf(route.params), route.params ?? route),
            theme,
            t,
          ) as never
        }
      />
    </Navigator.Navigator>
  );
});

/**
 * A navigation container kept in step with the outlet tree: the reconciler drives it from
 * router navigations, and native changes are written back to the tree.
 */
export function SyncedContainer({
  layout,
  children,
  onNativeState,
  slot,
}: {
  layout: NativeLayout;
  children: ReactNode;
  /** The slot whose container this is; undefined for the app's root container. */
  slot?: string;
  onNativeState?: (state: NativeState | undefined) => void;
}) {
  const router = useRouter() as AnyFlyck;
  const ref = useRef<Container>(null);
  // The reconciler and the inspector subscribe to the tree, so they're made outside render: in
  // the container's callbacks or this component's effect, whichever comes first. A StrictMode
  // remount disposes them, and the effect makes new ones that start from the container's state.
  // Keyed by the layout's content, since a slot passes a new layout object on each render.
  const layoutKey = JSON.stringify(layout);
  const live = useRef<
    | {
        key: string;
        reconciler: Reconciler;
        inspector: NativeInspector;
        lifetimes: ReturnType<typeof connectNativeLifetimes> | undefined;
      }
    | undefined
  >(undefined);
  const connect = () => {
    const key = `${layoutKey} ${slot ?? ""}`;
    if (live.current?.key === key) return { ...live.current, fresh: false };
    live.current?.reconciler.dispose();
    live.current?.inspector.dispose();
    live.current?.lifetimes?.dispose();
    live.current = {
      key,
      reconciler: createReconciler({
        tree: router.outlets,
        layout,
        dispatch: (action) => dispatchFromRouter(() => ref.current?.dispatch(action)),
      }),
      // Streams this container's sync state to the devtools panel in development.
      inspector: connectNativeInspector({
        // Each slot's container shows on its own in the panel; commands and the Timeline go to
        // the app's router, through the root container.
        windowId: slot === undefined ? "main" : `main @${slot}`,
        tree: router.outlets,
        layout,
        ...(slot === undefined ? { router } : {}),
      }),
      // In development, checks that native lets go of the screens the router removes.
      lifetimes: development ? connectNativeLifetimes(router.outlets) : undefined,
    };
    return { ...live.current, fresh: true };
  };
  useEffect(() => {
    const { reconciler, fresh } = connect();
    // A remount finds the container already reporting; a first mount hears from it in onReady.
    const state = ref.current?.isReady?.() === true ? ref.current.getRootState() : undefined;
    if (fresh && state !== undefined) reconciler.ready(state);
    return () => {
      live.current?.reconciler.dispose();
      live.current?.inspector.dispose();
      live.current?.lifetimes?.dispose();
      live.current = undefined;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router, layoutKey, slot]);
  const probe = useContext(NativeProbeContext);
  const report = (state: NativeState | undefined) => {
    // The probe is the root container's; a slot's own container would overwrite it.
    if (probe !== null && slot === undefined) {
      probe.state = state;
      probe.container = ref.current;
    }
    const { inspector, lifetimes } = connect();
    inspector.reportNative(state);
    lifetimes?.report(state);
    if (state !== undefined) instrumentationOf(router)?.nativeState();
    onNativeState?.(state);
  };
  return (
    <NavigationContainer
      ref={ref as never}
      onReady={() => {
        const state = ref.current!.getRootState();
        connect().reconciler.ready(state);
        report(state);
      }}
      onStateChange={(state) => {
        connect().reconciler.onStateChange(state as NativeState | undefined);
        report(state as NativeState | undefined);
      }}
    >
      {children}
    </NavigationContainer>
  );
}
