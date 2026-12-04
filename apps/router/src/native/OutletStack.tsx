import type { AnyRouteMatch } from "@tanstack/router-core";
import { createSplitNavigator, createStackNavigator, NavigationContainer, useRoute } from "nitro-ui-navigation";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { OutletEntry, OutletTreeSnapshot } from "../history/outletHistory";
import type { Presentation, ScreenOptions } from "../router/augment";
import { MatchContext } from "../router/context";
import { useRouter } from "../router/hooks";
import { Matches } from "../router/Matches";
import type { AnyNitroRouter } from "../router/createRouter";
import { connectDevtools } from "../devtools/client";
import {
  createReconciler,
  NATIVE_KEY_PARAM,
  nativeKeyOf,
  SCREEN_ROUTE,
  type NativeLayout,
  type NativeState,
} from "./reconciler";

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

function EntryScreen({ depth }: { depth: number }) {
  const router = useRouter() as AnyNitroRouter;
  const route = useRoute();
  const { snapshot } = useOutlets();
  const entry = findEntry(snapshot, nativeKeyOf(route.params));
  const matches = (entry?.host === true ? hostMatches(snapshot) : entry?.matches) as
    | readonly AnyRouteMatch[]
    | undefined;
  if (matches === undefined) {
    // A screen whose data was forgotten after a redirect waits for its next load.
    const Pending = (router.options as { defaultPendingComponent?: () => ReactNode }).defaultPendingComponent;
    return entry?.status === "committed" && entry.host !== true && Pending !== undefined ? <Pending /> : null;
  }
  return (
    <MatchContext.Provider value={{ matches }}>
      <Matches matches={matches} depth={entry?.modal === true ? modalDepth(router, matches, depth) : depth} />
    </MatchContext.Provider>
  );
}

type RouteOptions = { screen?: ScreenOptions; presentation?: Presentation };

/** How a modal or sheet route is presented: a full page sheet, or a sheet resting at half height. */
const presentations: Record<Presentation, ScreenOptions> = {
  card: {},
  modal: { presentation: "modal" },
  sheet: { presentation: "modal", sheetAllowedDetents: [0.5, 1], sheetGrabberVisible: true },
};

/** The leaf route's `screen` options for a screen, in its parent navigator's terms. */
function screenOptions(router: AnyNitroRouter, entry: OutletEntry | undefined): ScreenOptions {
  // The tabs show their own stacks' bars.
  if (entry?.host === true) return { headerShown: false };
  const leaf = (entry?.matches as readonly AnyRouteMatch[] | undefined)?.at(-1);
  if (leaf === undefined) return {};
  const route = (router.routesById as Record<string, { options: RouteOptions }>)[leaf.routeId];
  // A redirect can present a card route as a modal.
  const own = route?.options.presentation ?? "card";
  const presentation = entry?.modal === true && own === "card" ? "modal" : own;
  return { ...presentations[presentation], ...route?.options.screen };
}

/**
 * One outlet's stack: a native stack whose screens are the outlet's entries. A split shows the
 * first entry as its sidebar and stacks the rest over it as details, on one stack at compact width.
 */
export function OutletStack({ outlet, depth, split = false }: { outlet: string; depth: number; split?: boolean }) {
  const router = useRouter() as AnyNitroRouter;
  const [root] = useState(() => router.outlets.snapshot().outlets[outlet]![0]!.nativeKey);
  const component = useMemo(
    () =>
      function Screen() {
        return <EntryScreen depth={depth} />;
      },
    [depth],
  );
  const Navigator = split ? Split : Stack;
  return (
    <Navigator.Navigator>
      <Navigator.Screen
        name={SCREEN_ROUTE}
        component={component}
        initialParams={{ [NATIVE_KEY_PARAM]: root }}
        options={({ route }: { route: { params?: object } }) =>
          screenOptions(router, findEntry(router.outlets.snapshot(), nativeKeyOf(route.params))) as never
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
}: {
  layout: NativeLayout;
  children: ReactNode;
  onNativeState?: (state: NativeState | undefined) => void;
}) {
  const router = useRouter() as AnyNitroRouter;
  const ref = useRef<Container>(null);
  const reconciler = useMemo(
    () => createReconciler({ tree: router.outlets, layout, dispatch: (action) => ref.current?.dispatch(action) }),
    [router, layout],
  );
  // Streams this container's sync state to the devtools panel in development.
  const devtools = useMemo(() => connectDevtools({ windowId: "main", tree: router.outlets, layout }), [router, layout]);
  useEffect(
    () => () => {
      reconciler.dispose();
      devtools.dispose();
    },
    [reconciler, devtools],
  );
  const probe = useContext(NativeProbeContext);
  const report = (state: NativeState | undefined) => {
    if (probe !== null) {
      probe.state = state;
      probe.container = ref.current;
    }
    devtools.reportNative(state);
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
