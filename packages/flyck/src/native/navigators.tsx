import type { AnyRoute, AnyRouteMatch } from "@tanstack/router-core";
import { tabPath } from "./reconciler";
import * as navigationModule from "nitro-ui-navigation";
import { createBottomTabNavigator } from "nitro-ui-navigation";
// capabilities — begin
import { gateCapability, gateScreenOptions } from "../capabilities";
// capabilities — end
import { memo, useContext, useMemo, useState, useSyncExternalStore, type ComponentType, type ReactNode } from "react";
import type { ScreenOptions } from "../router/augment";
import { SlotOutletContext, type RenderNavigator } from "../router/context";
import type { AnyFlyck } from "../router/createRouter";
import { useRouter } from "../router/hooks";
import { Matches } from "../router/Matches";
import { OutletStack, SyncedContainer } from "./OutletStack";
import { hasTabPress, tabPressListener } from "./events";
import type { OutletTreeSnapshot } from "../history/outletHistory";
import { useOptionalTheme } from "../extensions/presentation";
// i18n — begin
import { useT } from "../extensions/presentation";
// i18n — end
import { inMatchScope, layoutScreenOptions, routeScreen, themeScreenOptions } from "./screenOptions";
// tab-variants — begin
import { Platform } from "nitro-ui-core";
import { checkTabCount, tabPopCount } from "./tabVariants";
import { TabAccessoryPlacementContext } from "./tabAccessory";

/** Hands the navigator's accessory placement to the router's own hook. */
function AccessoryPlacement({ children }: { children: ReactNode }) {
  // Only rendered when the capability is supported, so the hook exists.
  const placement = (
    navigationModule as { useTabAccessoryPlacement: () => "inline" | "expanded" }
  ).useTabAccessoryPlacement();
  return <TabAccessoryPlacementContext.Provider value={placement}>{children}</TabAccessoryPlacementContext.Provider>;
}
// tab-variants — end

const Tabs = createBottomTabNavigator();

/**
 * Reads what a tab navigator's options come from: each tab's top committed matches, and every
 * committed entry's matches, since a commit is how an invalidate reaches the screens. Kept as the
 * same array while none of them changed, so a focus change or a pending entry renders nothing.
 */
export function createTabInputsReader(tree: { snapshot(): OutletTreeSnapshot }) {
  let last: readonly unknown[] = [];
  return (): readonly unknown[] => {
    const next: unknown[] = [];
    for (const stack of Object.values(tree.snapshot().outlets)) {
      for (const entry of stack) if (entry.matches !== undefined) next.push(entry.matches);
      next.push(stack.length);
    }
    if (next.length === last.length && next.every((value, index) => value === last[index])) return last;
    last = next;
    return last;
  };
}

/**
 * A tabs layout's tab navigator. Each tab is named by its route id and shows the tab's own
 * stack, whose screens render from the tab route down.
 */
function TabsNavigator({ layoutId, tabs, depth }: { layoutId: string; tabs: readonly string[]; depth: number }) {
  // Route and layout option functions (`screen`, `screenOptions`, tab badges) read state outside
  // React by contract and re-run whenever this renders, as after router.invalidate(). The React
  // Compiler would memoise their results against unchanged arguments, so this never compiles.
  "use no memo";
  const router = useRouter() as AnyFlyck;
  // Not the whole snapshot: a tab switch changes only which outlet is focused, which the options
  // don't read, and would otherwise run every tab's option functions again.
  const readInputs = useMemo(() => createTabInputsReader(router.outlets), [router]);
  useSyncExternalStore(router.outlets.subscribe, readInputs);
  const snapshot = router.outlets.snapshot();
  // The tab navigator mounts on the tab the router focuses; later switches go through the reconciler.
  const [initial] = useState(
    () => tabPath(router.nativeLayout, snapshot.focused).find((tab) => tabs.includes(tab)) ?? tabs[0],
  );
  const routes = router.routesById as Record<string, AnyRoute>;
  const theme = useOptionalTheme();
  const renderSlot = useContext(SlotOutletContext);
  const accessoryName = (routes[layoutId]?.options as { accessory?: string } | undefined)?.accessory;
  // The accessory slot renders once and stays mounted while the tabs switch.
  const accessory = useMemo(
    () =>
      // capabilities — begin
      accessoryName === undefined || renderSlot === null || !gateCapability("tabAccessory") ? undefined : (
        // capabilities — end
        <AccessoryPlacement>{renderSlot(accessoryName)}</AccessoryPlacement>
      ),
    [accessoryName, renderSlot],
  );
  // i18n — begin
  // A locale switch re-renders the navigator, so the tab titles re-run in the new locale.
  const t = useT();
  // i18n — end
  // capabilities — begin
  const layoutOptions: ScreenOptions = gateScreenOptions({
    ...themeScreenOptions(theme),
    ...layoutScreenOptions(routes, layoutId, theme, t),
  });
  // capabilities — end
  const tabOptions = (tab: string) => {
    const matches = snapshot.outlets[tab]?.at(-1)?.matches as readonly AnyRouteMatch[] | undefined;
    const match = matches?.find((candidate) => candidate.routeId === tab);
    return inMatchScope(routeScreen(routes, tab, match, theme, t), { matches, routeId: tab }, router as never);
  };
  const screens = useMemo(
    () =>
      tabs.map((tab) => {
        const split = router.navigators[tab]?.kind === "split";
        const TabStack = () => <OutletStack outlet={tab} depth={depth} layoutId={tab} split={split} />;
        // A tab route's `onTabPress` hears each tap on its bar item before the navigator acts on it.
        // capabilities — begin
        if (!hasTabPress(router, tab) || !gateCapability("tabPress")) return { tab, component: TabStack };
        // capabilities — end
        return { tab, component: TabStack, listeners: { tabPress: tabPressListener(router, tab) } };
      }),
    [router, tabs, depth],
  );
  // tab-variants — begin
  const options = Object.fromEntries(tabs.map((tab) => [tab, tabOptions(tab)]));
  checkTabCount(
    layoutId,
    tabs.map((tab) => ({ id: tab, hidden: (options[tab] as { tabHidden?: boolean }).tabHidden === true })),
    Platform.OS,
  );
  // Tapping the selected tab pops its stack to the root; at the root the tab scrolls to its top.
  const onTabReselect = (tab: string) => {
    const count = tabPopCount(router.outlets.snapshot(), tab);
    if (count === 0) return false;
    // The back button's path, so the native stack animates one pop and the tabs stay mounted.
    router.history.go(-count);
    return true;
  };
  // tab-variants — end
  return (
    <Tabs.Navigator
      initialRouteName={initial}
      screenOptions={layoutOptions as never}
      accessory={accessory}
      // capabilities — begin
      {...(gateCapability("tabReselect") ? { onTabReselect } : {})}
      // capabilities — end
    >
      {screens.map(({ tab, component, listeners }) => (
        <Tabs.Screen
          key={tab}
          name={tab}
          component={component}
          options={options[tab] as never}
          {...(listeners === undefined ? {} : { listeners: listeners as never })}
        />
      ))}
    </Tabs.Navigator>
  );
}

/**
 * `__root`'s navigator: a native stack holding modals and the tabs, unless `__root` sets tabs.
 * Memoized: it has no props, and `__root`'s outlet renders it again on every navigation.
 */
const RootNavigator = memo(function RootNavigator() {
  const router = useRouter() as AnyFlyck;
  const layout = router.nativeLayout;
  const root = router.navigators.__root__;
  let content: ReactNode;
  if (layout.kind === "tabs") {
    content = <TabsNavigator layoutId="__root__" tabs={root?.kind === "tabs" ? root.tabs : layout.tabs} depth={1} />;
  } else {
    content = <OutletStack outlet={layout.outlet} depth={1} layoutId="__root__" split={root?.kind === "split"} />;
  }
  return <SyncedContainer layout={layout}>{content}</SyncedContainer>;
});

type DrawerNavigatorComponent = ComponentType<{ layoutId: string; children: ReactNode }>;

let DrawerNavigator: DrawerNavigatorComponent | undefined;

/**
 * Installs the navigator that `navigator: "drawer"` layouts render. flyck/entry does this when the
 * route tree has a drawer layout, so an app without one doesn't ship the drawer.
 */
export function setDrawerNavigator(component: DrawerNavigatorComponent | undefined) {
  DrawerNavigator = component;
}

/**
 * Renders the native container in place of a navigator layout's `<Outlet />`: the root
 * navigator for `__root`, and a tab navigator for a tabs layout. A tab's stack is rendered by
 * its tab, so the tab route's own outlet renders in place inside each of its screens.
 */
export function createRenderNavigator(router: AnyFlyck): RenderNavigator {
  return (match: AnyRouteMatch, depth: number) => {
    if (depth === 0 && match.routeId === "__root__") return <RootNavigator />;
    const navigator = (router.routesById as Record<string, AnyRoute>)[match.routeId]?.options.navigator;
    if (navigator === "drawer") {
      if (DrawerNavigator === undefined) {
        throw new Error(
          `${match.routeId}: navigator "drawer" needs the drawer navigator, which flyck/entry installs when the route tree has a drawer layout and flyck/kit/testing always installs.`,
        );
      }
      // A drawer wraps the child route in place, inside the screen it shows in.
      return (
        <DrawerNavigator layoutId={match.routeId}>
          <Matches depth={depth + 1} />
        </DrawerNavigator>
      );
    }
    const info = router.navigators[match.routeId];
    if (info?.kind !== "tabs") return undefined;
    return <TabsNavigator key={match.routeId} layoutId={match.routeId} tabs={info.tabs} depth={depth + 1} />;
  };
}
