import { getPreferences } from "../app/preferences";
import { localFlags } from "../flags";
import { useT } from "@flyck/i18n";
import type { QueryClient } from "@tanstack/query-core";
import { createRootRouteWithContext, Link, Outlet } from "flyck";
import { Text, View } from "nitro-ui-renderer";
import { auth } from "../app/session";
import { persistedStateLoaded } from "../app/persist";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  // The session reaches every route as `context.auth`; sign-out resets the stacks to sign-in.
  auth,
  // Settings › Privacy › Secure screens: blocks screenshots and recordings and hides the app in
  // the switcher. Settings invalidates the router when it changes, which re-reads this.
  secure: () => getPreferences().secureScreens,
  // Feature flags from the local provider: Settings › Developer › Feature flags overrides them.
  flags: { adapter: localFlags },
  // The chats' flags, settings and profile come back from the database before the first screen.
  beforeLoad: () => persistedStateLoaded,
  component: () => <Outlet />,
  notFoundComponent: function NotFound() {
    const t = useT();
    return (
      <View layout={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12 }}>
        <Text fontSize={20}>{t("No such conversation")}</Text>
        <Link to="/">
          <Text color={0x007affff}>{t("Back to the chats")}</Text>
        </Link>
      </View>
    );
  },
});
