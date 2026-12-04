import type { AnyRoute, AnyRouteMatch } from "@tanstack/router-core";
import { createBottomTabNavigator } from "nitro-ui-navigation";
import { useMemo, useState, type ReactNode } from "react";
import type { ScreenOptions } from "../router/augment";
import type { RenderNavigator } from "../router/context";
import type { AnyNitroRouter } from "../router/createRouter";
import { useRouter } from "../router/hooks";
import { OutletStack, SyncedContainer, useOutlets } from "./OutletStack";

const Tabs = createBottomTabNavigator();

type TabRouteOptions = { screen?: ScreenOptions; screenOptions?: ScreenOptions };

/**
 * A tabs layout's tab navigator. Each tab is named by its route id and shows the tab's own
 * stack, whose screens render from the tab route down.
 */
function TabsNavigator({ layoutId, tabs, depth }: { layoutId: string; tabs: readonly string[]; depth: number }) {
  const router = useRouter() as AnyNitroRouter;
  const { snapshot } = useOutlets();
  // The tab navigator mounts on the tab the router focuses; later switches go through the reconciler.
  const [initial] = useState(() => (tabs.includes(snapshot.focused) ? snapshot.focused : tabs[0]));
  const routes = router.routesById as Record<string, AnyRoute>;
  const layoutOptions = (routes[layoutId]?.options as TabRouteOptions | undefined)?.screenOptions;
  const screens = useMemo(
    () =>
      tabs.map((tab) => {
        const split = router.navigators[tab]?.kind === "split";
        const TabStack = () => <OutletStack outlet={tab} depth={depth} split={split} />;
        return {
          tab,
          component: TabStack,
          options: (routes[tab]?.options as TabRouteOptions | undefined)?.screen ?? {},
        };
      }),
    [router, routes, tabs, depth],
  );
  return (
    <Tabs.Navigator initialRouteName={initial} screenOptions={layoutOptions as never}>
      {screens.map(({ tab, component, options }) => (
        <Tabs.Screen key={tab} name={tab} component={component} options={options as never} />
      ))}
    </Tabs.Navigator>
  );
}

/** `__root`'s navigator: a native stack holding modals and the tabs, unless `__root` sets tabs. */
function RootNavigator() {
  const router = useRouter() as AnyNitroRouter;
  const layout = router.nativeLayout;
  const root = router.navigators.__root__;
  let content: ReactNode;
  if (layout.kind === "tabs") {
    content = <TabsNavigator layoutId="__root__" tabs={layout.tabs} depth={1} />;
  } else {
    content = <OutletStack outlet={layout.outlet} depth={1} split={root?.kind === "split"} />;
  }
  return <SyncedContainer layout={layout}>{content}</SyncedContainer>;
}

/**
 * Renders the native container in place of a navigator layout's `<Outlet />`: the root
 * navigator for `__root`, and a tab navigator for a tabs layout. A tab's stack is rendered by
 * its tab, so the tab route's own outlet renders in place inside each of its screens.
 */
export function createRenderNavigator(router: AnyNitroRouter): RenderNavigator {
  return (match: AnyRouteMatch, depth: number) => {
    if (depth === 0 && match.routeId === "__root__") return <RootNavigator />;
    const info = router.navigators[match.routeId];
    if (info?.kind !== "tabs") return undefined;
    return <TabsNavigator layoutId={match.routeId} tabs={info.tabs} depth={depth + 1} />;
  };
}
