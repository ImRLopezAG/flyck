import { NavigationIndependentTree, useRoute } from "@react-navigation/core";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  createReconciler,
  NATIVE_KEY_PARAM,
  nativeKeyOf,
  polyfilled,
  SCREEN_ROUTE,
  visibleNativeKeys,
  type NativeLayout,
  type NativeState,
} from "nitro-router/internal";
import { createBottomTabNavigator, createStackNavigator, NavigationContainer } from "nitro-ui-navigation";
import { TapGestureRecognizer, Text, useColorScheme, View } from "nitro-ui-renderer";
import { findEntry, missingGlobals, navigate, playerRouter, router, tabs, tree } from "./lab";

const Tab = createBottomTabNavigator();
const Stack = createStackNavigator();

type Container = { dispatch(action: object): void; getRootState(): NativeState };

const nativeStates = new Map<string, NativeState>();
const statusListeners = new Set<() => void>();
const statusChanged = () => statusListeners.forEach((listener) => listener());
const subscribeStatus = (listener: () => void) => {
  statusListeners.add(listener);
  const stops = [
    tree.subscribe(listener),
    router.subscribe("onResolved", listener),
    playerRouter.subscribe("onResolved", listener),
  ];
  return () => {
    statusListeners.delete(listener);
    stops.forEach((stop) => stop());
  };
};

function nativeKeys(state: NativeState | undefined) {
  return state?.routes.map((route) => nativeKeyOf(route.params));
}

export function syncStatus() {
  const snapshot = tree.snapshot();
  const problems: string[] = [];
  const mainState = nativeStates.get("main");
  const focusedTab = mainState?.routes[mainState.index]?.name;
  if (focusedTab !== snapshot.focused) problems.push(`tab native=${focusedTab} tree=${snapshot.focused}`);
  const outlets: [string, NativeState | undefined][] = [
    ...tabs.map((tab): [string, NativeState | undefined] => [
      tab,
      mainState?.routes.find((route) => route.name === tab)?.state as NativeState | undefined,
    ]),
    ["player", nativeStates.get("player")],
  ];
  for (const [id, state] of outlets) {
    if (state === undefined) continue;
    const want = visibleNativeKeys(snapshot.outlets[id]!);
    if (JSON.stringify(nativeKeys(state)) !== JSON.stringify(want)) problems.push(`${id} native≠tree`);
  }
  const top = (id: string) => snapshot.outlets[id]!.at(-1)!.href;
  if (router.state.resolvedLocation?.href !== top(snapshot.focused))
    problems.push(`router=${router.state.resolvedLocation?.href}`);
  if (playerRouter.state.resolvedLocation?.href !== top("player"))
    problems.push(`player=${playerRouter.state.resolvedLocation?.href}`);
  const stacks = outlets
    .map(([id]) => `${id}:${snapshot.outlets[id]!.map((entry) => shortHref(entry.href)).join(",")}`)
    .join(" ");
  return `${problems.length === 0 ? "SYNC OK" : `SYNC MISMATCH ${problems.join("; ")}`} | at ${router.state.resolvedLocation?.href} | ${stacks}`;
}

const useSyncStatus = () => useSyncExternalStore(subscribeStatus, syncStatus);

function Button({ label, onPress }: { label: string; onPress: () => void }) {
  // Callers pass fresh closures; keep one native recognizer and call the latest handler.
  const handler = useRef(onPress);
  handler.current = onPress;
  const gestures = useMemo(() => {
    const gesture = new TapGestureRecognizer();
    gesture.onTap = () => handler.current();
    return [gesture];
  }, []);
  return (
    <View
      gestureRecognizers={gestures}
      style={{ background: 0x2f6fedff, cornerRadius: 10 }}
      layout={{ marginTop: 10, paddingVertical: 10, paddingHorizontal: 14 }}
    >
      <Text color={0xffffffff}>{label}</Text>
    </View>
  );
}

function Label({ children, size }: { children: string; size?: number }) {
  const scheme = useColorScheme();
  return (
    <Text fontSize={size ?? 15} color={scheme === "dark" ? 0xffffffff : 0x000000ff}>
      {children}
    </Text>
  );
}

/** An href without the `/s/<space>` prefix, for compact labels. */
const shortHref = (href: string) => href.split("/").slice(3).join("/");

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function rapidPushes(tab: string) {
  for (const id of [1, 2, 3]) {
    navigate(`/s/demo/${tab}/${id}`);
    await pause(60);
  }
}

async function pushPopPush(list: string) {
  navigate(`${list}/1`);
  await pause(50);
  router.history.back();
  await pause(50);
  navigate(`${list}/2`);
}

/** A native screen renders the entry its native key names, from the matches that entry committed. */
function EntryScreen() {
  const route = useRoute();
  const nativeKey = nativeKeyOf(route.params);
  useSyncExternalStore(tree.subscribe, tree.snapshot);
  const status = useSyncStatus();
  const entry = findEntry(nativeKey);
  if (entry === undefined) return null;
  const match = entry.matches?.at(-1) as
    | { routeId: string; params: Record<string, string>; context: { space?: string }; loaderData?: string }
    | undefined;
  const [, , space, outlet] = entry.href.split("/");
  return (
    <View layout={{ flex: 1, padding: 16 }}>
      <Label size={22}>{entry.href}</Label>
      <Label>{`route ${match?.routeId ?? "(not loaded)"} · space ${match?.context.space ?? "?"}${match?.loaderData ? ` · data ${match.loaderData}` : ""}`}</Label>
      <Text fontSize={12} color={status.startsWith("SYNC OK") ? 0x1a8f3cff : 0xd02020ff} layout={{ marginTop: 8 }}>
        {status}
      </Text>
      {outlet === "player" ? (
        <Button
          label="Player queue"
          onPress={() => void playerRouter.navigate({ to: `/s/${space}/player/queue` } as never)}
        />
      ) : null}
    </View>
  );
}

function entryTitle(params: object | undefined) {
  const entry = findEntry(nativeKeyOf(params));
  return entry?.href.split("/").slice(3).join("/") ?? "";
}

function OutletStack({ outlet }: { outlet: string }) {
  const [root] = useState(() => tree.snapshot().outlets[outlet]![0]!.nativeKey);
  return (
    <Stack.Navigator>
      <Stack.Screen
        name={SCREEN_ROUTE}
        component={EntryScreen}
        initialParams={{ [NATIVE_KEY_PARAM]: root }}
        options={({ route }) => ({ title: entryTitle(route.params) })}
      />
    </Stack.Navigator>
  );
}

const tabScreens = Object.fromEntries(tabs.map((tab) => [tab, () => <OutletStack outlet={tab} />]));

function SyncedContainer({ id, layout, children }: { id: string; layout: NativeLayout; children: ReactNode }) {
  const ref = useRef<Container>(null);
  const reconciler = useMemo(
    () => createReconciler({ tree, layout, dispatch: (action) => ref.current?.dispatch(action) }),
    [layout],
  );
  useEffect(() => () => reconciler.dispose(), [reconciler]);
  const report = (state: NativeState | undefined) => {
    if (state !== undefined) nativeStates.set(id, state);
    statusChanged();
  };
  return (
    <NavigationContainer
      ref={ref as never}
      onReady={() => {
        const state = ref.current!.getRootState();
        report(state);
        reconciler.ready(state);
      }}
      onStateChange={(state) => {
        report(state as NativeState | undefined);
        reconciler.onStateChange(state as NativeState | undefined);
      }}
    >
      {children}
    </NavigationContainer>
  );
}

/** Router controls for the focused tab. Taps inside a stack nested in a tab do not reach the content on iOS 27. */
function Controls() {
  const snapshot = useSyncExternalStore(tree.subscribe, tree.snapshot);
  const href = snapshot.outlets[snapshot.focused]!.at(-1)!.href;
  const [, , space, outlet, id] = href.split("/");
  const next = `/s/${space}/${outlet}/${id === undefined ? 1 : Number(id) + 1}`;
  return (
    <View layout={{ flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 8 }}>
      <Small label={`Open ${shortHref(next)}`} onPress={() => navigate(next)} />
      <Small label="Router back" onPress={() => router.history.back()} />
      <Small label="Open b/7" onPress={() => navigate(`/s/${space}/b/7`)} />
      <Small label={`Rapid ${outlet}/1,2,3`} onPress={() => void rapidPushes(outlet!)} />
      <Small label="Replace" onPress={() => navigate(next, true)} />
      <Small label="Redirect" onPress={() => navigate(`/s/${space}/${outlet}/locked`)} />
      <Small label="Push-pop-push" onPress={() => void pushPopPush(`/s/${space}/${outlet}`)} />
      <Small label="Switch space" onPress={() => navigate(`/s/${space === "demo" ? "other" : "demo"}/${outlet}`)} />
    </View>
  );
}

function Small({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <View layout={{ marginRight: 6 }}>
      <Button label={label} onPress={onPress} />
    </View>
  );
}

const mainLayout: NativeLayout = { kind: "tabs", tabs: [...tabs] };
const playerLayout: NativeLayout = { kind: "stack", outlet: "player" };

export function App() {
  return (
    <View layout={{ flex: 1 }}>
      <View layout={{ flex: 1 }}>
        <SyncedContainer id="main" layout={mainLayout}>
          <Tab.Navigator initialRouteName={tree.snapshot().focused}>
            {tabs.map((tab) => (
              <Tab.Screen
                key={tab}
                name={tab}
                component={tabScreens[tab]!}
                options={{ title: `Tab ${tab.toUpperCase()}` }}
              />
            ))}
          </Tab.Navigator>
        </SyncedContainer>
      </View>
      <Controls />
      <View layout={{ height: 200 }}>
        <NavigationIndependentTree>
          <SyncedContainer id="player" layout={playerLayout}>
            <OutletStack outlet="player" />
          </SyncedContainer>
        </NavigationIndependentTree>
        <Text fontSize={11} color={missingGlobals.length === 0 ? 0x1a8f3cff : 0xd02020ff}>
          {`globals missing: ${missingGlobals.join(", ") || "none"} · polyfilled: ${polyfilled.join(", ") || "none"} · isServer ${String(router.isServer)}`}
        </Text>
      </View>
    </View>
  );
}
