import { getPreferences } from "../lib/preferences";
import { localFlags } from "../lib/flags";
import { useT } from "@flyck/i18n";
import type { QueryClient } from "@tanstack/query-core";
import { createRootRouteWithContext, Link, Outlet, useRouter } from "flyck";
import { useCallback } from "react";
import { useIncomingShares } from "./modules/store/incoming";
import { Text, View } from "nitro-ui-renderer";
import { auth } from "../lib/session";
import { persistedStateLoaded, settingsLoaded } from "../lib/persist";
import { RootEffects } from "./modules/components/root-effects";
import { memoryAdapter } from "../lib/telemetry";
import { purchaseOptions } from "../lib/purchases";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  // The session reaches every route as `context.auth`; sign-out resets the stacks to sign-in.
  auth,
  // Settings › Privacy › Secure screens: blocks screenshots and recordings and hides the app in
  // the switcher. Settings invalidates the router when it changes, which re-reads this.
  secure: () => getPreferences().secureScreens,
  // Feature flags from the local provider: Settings › Developer › Feature flags overrides them.
  flags: { adapter: localFlags },
  // Usage data through @flyck/telemetry, held on the device until the user agrees.
  telemetry: { adapters: [memoryAdapter], consent: false },
  // A notification that arrives while the app is open shows as the system banner; the
  // conversation route quiets its own chat's.
  notification: { foreground: () => "banner" },
  // Flyck Chat Premium, through StoreKit 2 and Play Billing.
  purchases: purchaseOptions,
  // The sign-in screen needs privacy settings but never reads the chat list.
  beforeLoad: () => (auth.state().status === "signedOut" ? settingsLoaded : persistedStateLoaded),
  component: function Root() {
    const router = useRouter();
    // Content another app shared opens "Share to…".
    useIncomingShares(useCallback(() => void router.navigate({ to: "/share-to" }), [router]));
    return (
      <>
        <RootEffects />
        <Outlet />
      </>
    );
  },
  notFoundComponent: function NotFound() {
    const t = useT();
    return (
      <View className="flex-1 items-center justify-center gap-3">
        <Text fontSize={20} numberOfLines={1} iosRenderer="core-text">
          {t("No such conversation")}
        </Text>
        <Link to="/">
          <Text color={0x007affff} numberOfLines={1} iosRenderer="core-text">
            {t("Back to the chats")}
          </Text>
        </Link>
      </View>
    );
  },
});
