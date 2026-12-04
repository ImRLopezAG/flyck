import type { AnyRouteMatch } from "@tanstack/router-core";
import { useRoute } from "@react-navigation/core";
import { createStackNavigator, NavigationContainer } from "nitro-ui-navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { OutletEntry, OutletTreeSnapshot } from "../history/outletHistory";
import type { ScreenOptions } from "../router/augment";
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

type Container = { dispatch(action: object): void; getRootState(): NativeState };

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

function useOutlets() {
  const router = useRouter() as AnyNitroRouter;
  // Read the snapshot from the hook's return value: React Compiler caches other reads.
  const snapshot = useSyncExternalStore(router.outlets.subscribe, router.outlets.snapshot);
  return { tree: router.outlets, snapshot };
}

/** A native screen renders the matches its history entry committed, from `depth` down. */
function EntryScreen({ depth }: { depth: number }) {
  const route = useRoute();
  const { snapshot } = useOutlets();
  const entry = findEntry(snapshot, nativeKeyOf(route.params));
  const matches = entry?.matches as readonly AnyRouteMatch[] | undefined;
  if (matches === undefined) return null;
  return (
    <MatchContext.Provider value={{ matches }}>
      <Matches matches={matches} depth={depth} />
    </MatchContext.Provider>
  );
}

/** The leaf route's `screen` options for a screen, in its parent navigator's terms. */
function screenOptions(router: AnyNitroRouter, entry: OutletEntry | undefined): ScreenOptions {
  const leaf = (entry?.matches as readonly AnyRouteMatch[] | undefined)?.at(-1);
  if (leaf === undefined) return {};
  const route = (router.routesById as Record<string, { options: { screen?: ScreenOptions } }>)[leaf.routeId];
  return route?.options.screen ?? {};
}

/** One outlet's stack: a native stack whose screens are the outlet's entries. */
export function OutletStack({ outlet, depth }: { outlet: string; depth: number }) {
  const router = useRouter() as AnyNitroRouter;
  const [root] = useState(() => router.outlets.snapshot().outlets[outlet]![0]!.nativeKey);
  const component = useMemo(
    () =>
      function Screen() {
        return <EntryScreen depth={depth} />;
      },
    [depth],
  );
  return (
    <Stack.Navigator>
      <Stack.Screen
        name={SCREEN_ROUTE}
        component={component}
        initialParams={{ [NATIVE_KEY_PARAM]: root }}
        options={({ route }) =>
          screenOptions(router, findEntry(router.outlets.snapshot(), nativeKeyOf(route.params))) as never
        }
      />
    </Stack.Navigator>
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
  const report = (state: NativeState | undefined) => {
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

const rootLayout: NativeLayout = { kind: "stack", outlet: "main" };

/** `__root`'s navigator: a native stack, unless `__root` sets another `navigator`. */
export function RootNavigator() {
  useOutlets();
  return (
    <SyncedContainer layout={rootLayout}>
      <OutletStack outlet="main" depth={1} />
    </SyncedContainer>
  );
}
