import { instrumentationOf } from "../router/instrumentation";
import { cancelHeaderSearchWrite } from "./headerSearch";
import type { AnyRouteMatch } from "@tanstack/router-core";
import * as navigationModule from "nitro-ui-navigation";
import {
  createSplitNavigator,
  createStackNavigator,
  NavigationContainer,
  useNavigation,
  useRoute,
} from "nitro-ui-navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { OutletEntry, OutletTreeSnapshot } from "../history/outletHistory";
import { MatchContext } from "../router/context";
import { useRouter } from "../router/hooks";
import { Matches } from "../router/Matches";
import type { AnyNitroRouter } from "../router/createRouter";
import type { ScreenOptions } from "../router/augment";
import { connectDevtools } from "../devtools/client";
import { nativeRelaunch } from "../devtools/relaunch";
import {
  createReconciler,
  NATIVE_KEY_PARAM,
  nativeKeyOf,
  SCREEN_ROUTE,
  type NativeLayout,
  type NativeState,
} from "./reconciler";
import { dispatchFromRouter, ScreenContext, useScreenPrevention, type NativePreventRemove } from "./screenEvents";
import { useOptionalTheme } from "../theme/useTheme";
// i18n — begin
import { useT } from "../i18n/react";
// i18n — end
// keyboard — begin
import { KeyboardScreen } from "./KeyboardScreen";
// keyboard — end
import {
  releaseBarPresses,
  ScreenOptionsContext,
  screenOptions,
  showsSlotDefault,
  slotDefaultOptions,
} from "./screenOptions";

/** Exported by nitro-ui-navigation only with the #933 patch; without it nothing is prevented natively. */
const nativePreventRemove: NativePreventRemove =
  (navigationModule as { usePreventRemove?: NativePreventRemove }).usePreventRemove ?? (() => {});

const Stack = createStackNavigator();
const Split = createSplitNavigator();

type Container = { dispatch(action: object): void; getRootState(): NativeState };

/** Lets the test harness read the root container's native state and send it native actions. */
export interface NativeProbe {
  state?: NativeState | undefined;
  container?: { dispatch(action: object): void } | null;
}

export const NativeProbeContext = createContext<NativeProbe | null>(null);

/** The entry a native screen shows; a pending replace keeps showing the entry it replaces. */
export function findEntry(snapshot: OutletTreeSnapshot, nativeKey: string | undefined): OutletEntry | undefined {
  if (nativeKey === undefined) return undefined;
  for (const stack of Object.values(snapshot.outlets)) {
    for (const entry of stack) {
      if (entry.nativeKey === nativeKey) return entry;
      if (entry.replacing?.nativeKey === nativeKey) return entry.replacing;
    }
  }
  return undefined;
}

export function useOutlets() {
  const router = useRouter() as AnyNitroRouter;
  // Read the snapshot from the hook's return value: React Compiler caches other reads.
  const snapshot = useSyncExternalStore(router.outlets.subscribe, router.outlets.snapshot);
  return { tree: router.outlets, snapshot };
}

/** The matches the screen hosting the tabs renders: the focused tab's, or any tab's that has loaded. */
function hostMatches(snapshot: OutletTreeSnapshot) {
  const focused = snapshot.outlets[snapshot.focused]?.at(-1);
  const candidates = [focused, ...Object.values(snapshot.outlets).flat()];
  return candidates.find((entry) => entry?.host !== true && entry?.matches !== undefined)?.matches;
}

/** A native screen renders the matches its history entry committed, from `depth` down. */
/**
 * A modal sits on the root stack, but its matches still include the navigator layouts and tab
 * it was declared under. Its screen renders from below the last of them, so it shows the modal
 * route rather than the tabs again.
 */
function modalDepth(router: AnyNitroRouter, matches: readonly AnyRouteMatch[], depth: number) {
  const tabs = new Set(Object.values(router.navigators).flatMap((info) => (info.kind === "tabs" ? info.tabs : [])));
  let start = depth;
  matches.forEach((match, index) => {
    if (router.navigators[match.routeId] !== undefined || tabs.has(match.routeId)) start = Math.max(start, index + 1);
  });
  return Math.min(start, matches.length - 1);
}

function EntryScreen({ depth, outlet }: { depth: number; outlet: string }) {
  const router = useRouter() as AnyNitroRouter;
  const route = useRoute();
  const navigation = useNavigation<{ setOptions(options: object): void; dispatch(action: object): void }>();
  const { snapshot } = useOutlets();
  const entry = findEntry(snapshot, nativeKeyOf(route.params));
  const slotDefault = showsSlotDefault(router, outlet, entry);
  const setOptions = useCallback(
    (options: ScreenOptions) => navigation.setOptions(slotDefault ? slotDefaultOptions(options) : options),
    [navigation, slotDefault],
  );
  const matches = (entry?.host === true ? hostMatches(snapshot) : entry?.matches) as
    | readonly AnyRouteMatch[]
    | undefined;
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
  useEffect(
    () => () => {
      releaseBarPresses(leafId);
      cancelHeaderSearchWrite(leafId);
    },
    [leafId],
  );
  const start = matches === undefined ? depth : entry?.modal === true ? modalDepth(router, matches, depth) : depth;
  // Memoized, so a navigator re-render after `useScreenOptions` does not render the route again.
  const content = useMemo(
    () =>
      matches === undefined ? null : (
        <MatchContext.Provider value={{ matches }}>
          <Matches matches={matches} depth={start} />
        </MatchContext.Provider>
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
export function OutletStack({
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
  const router = useRouter() as AnyNitroRouter;
  // Options follow the tree, so a screen whose matches commit after it mounts, as a tab's first
  // screen on its first selection, gets its route's options.
  const { snapshot } = useOutlets();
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
          screenOptions(router, outlet, layoutId, findEntry(snapshot, nativeKeyOf(route.params)), theme, t) as never
        }
      />
    </Navigator.Navigator>
  );
}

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
  const router = useRouter() as AnyNitroRouter;
  const ref = useRef<Container>(null);
  const reconciler = useMemo(
    () =>
      createReconciler({
        tree: router.outlets,
        layout,
        dispatch: (action) => dispatchFromRouter(() => ref.current?.dispatch(action)),
      }),
    [router, layout],
  );
  // Streams this container's sync state to the devtools panel in development.
  const devtools = useMemo(
    () =>
      connectDevtools({
        // Each slot's container shows on its own in the panel; commands and the Timeline go to
        // the app's router, through the root container.
        windowId: slot === undefined ? "main" : `main @${slot}`,
        tree: router.outlets,
        layout,
        ...(slot === undefined ? { router } : {}),
        relaunch: (options) => {
          const relaunch = nativeRelaunch();
          if (relaunch === undefined)
            console.warn("nitro-router devtools: relaunching needs nitro-router's native module.");
          else relaunch(options);
        },
      }),
    [router, layout, slot],
  );
  useEffect(
    () => () => {
      reconciler.dispose();
      devtools.dispose();
    },
    [reconciler, devtools],
  );
  const probe = useContext(NativeProbeContext);
  const report = (state: NativeState | undefined) => {
    // The probe is the root container's; a slot's own container would overwrite it.
    if (probe !== null && slot === undefined) {
      probe.state = state;
      probe.container = ref.current;
    }
    devtools.reportNative(state);
    if (state !== undefined) instrumentationOf(router)?.nativeState();
    onNativeState?.(state);
  };
  return (
    <NavigationContainer
      ref={ref as never}
      onReady={() => {
        const state = ref.current!.getRootState();
        reconciler.ready(state);
        report(state);
      }}
      onStateChange={(state) => {
        reconciler.onStateChange(state as NativeState | undefined);
        report(state as NativeState | undefined);
      }}
    >
      {children}
    </NavigationContainer>
  );
}
