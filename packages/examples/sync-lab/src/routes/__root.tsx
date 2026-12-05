// purchases — begin
import { purchaseOptions } from "../purchases";
// purchases — end
import { createContext } from "react";
import { createRootRouteWithContext, Outlet } from "nitro-router";
import { View } from "nitro-ui-renderer";
import { Text } from "../components/Text";
// notifications-routing — begin
import { MessageToast } from "../components/MessageToast";
// notifications-routing — end
import { sentry } from "nitro-router/telemetry/sentry";
import { posthog } from "nitro-router/telemetry/posthog";
import { env } from "../env";
import { labFlags } from "../flags";
import { labAuth } from "../labAuth";

/** Telemetry goes to the mock server in .env; without one only Sentry is configured. */
const telemetryHost = typeof env.NITRO_PUBLIC_TELEMETRY_HOST === "string" ? env.NITRO_PUBLIC_TELEMETRY_HOST : undefined;

/** Read by screens to check that __root's providers wrap every navigator. */
export const LabName = createContext("missing");

export const Route = createRootRouteWithContext<{ lab: string }>()({
  // purchases — begin
  purchases: purchaseOptions,
  // purchases — end
  auth: labAuth,
  flags: { adapter: labFlags },
  telemetry: {
    adapters: [
      sentry({ release: "sync-lab@1" }),
      ...(telemetryHost === undefined
        ? []
        : [posthog({ apiKey: "sync-lab", host: telemetryHost, distinctId: "sync-lab-install" })]),
    ],
    // Nothing is sent until the telemetry lab grants consent.
    consent: false,
  },
  component: function Root() {
    return (
      <LabName.Provider value={Route.useRouteContext({ select: (context: { lab: string }) => context.lab }) as string}>
        {/* Nothing else renders at the root, so every screen keeps its whole area. The player slot is the tabs layout's accessory, and the app-state log is the /app-state lab. */}
        <Outlet />
      </LabName.Provider>
    );
  },
  // notifications-routing — begin
  toast: ({ theme }) => ({
    maxVisible: 3,
    // Colour only, so a bottom toast without extras can be the Snackbar on Android.
    style: { backgroundColor: theme?.colorScheme === "dark" ? "#2c2c2e" : "#323232" },
    variants: { message: { render: MessageToast, duration: "infinite" } },
  }),
  // notifications-routing — end
  notFoundComponent: () => (
    <View layout={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <Text>Lab route not found</Text>
    </View>
  ),
});
