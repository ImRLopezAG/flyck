import { Text, View } from "nitro-ui-renderer";
import { useSyncExternalStore } from "react";
import type { AnyNitroRouter } from "../router/createRouter";
import { useRouterState } from "../router/hooks";
import { overlayVisible, subscribeOverlay } from "./overlayState";

/**
 * The development overlay the devtools panel toggles: the router's current URL and route
 * breadcrumb, at the bottom of the screen above every navigator.
 */
export function DevtoolsOverlay({ router }: { router: AnyNitroRouter }) {
  const visible = useSyncExternalStore(subscribeOverlay, overlayVisible, overlayVisible);
  const href = useRouterState({ router, select: (state) => state.location.href });
  const crumbs = useRouterState({
    router,
    select: (state) => state.matches.map((match) => match.routeId).join(" › "),
  });
  if (!visible) return null;
  return (
    <View
      layout={{ position: "absolute", left: 12, right: 12, bottom: 48, padding: 10 }}
      style={{ background: 0x000000cc, cornerRadius: 10 }}
    >
      <Text fontSize={14} color={0xffffffff}>
        {href}
      </Text>
      <Text fontSize={11} color={0xbbbbbbff}>
        {crumbs}
      </Text>
    </View>
  );
}
