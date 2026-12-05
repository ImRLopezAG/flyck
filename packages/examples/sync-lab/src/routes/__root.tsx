// purchases — begin
import { purchaseOptions } from "../purchases";
// purchases — end
import { createContext, useState } from "react";
import { createRootRouteWithContext, Outlet } from "nitro-router";
import { useAppState, useAppStateEffect } from "nitro-router/state";
import { Text, View } from "nitro-ui-renderer";

/** The window's app state and the transitions seen since launch, for lifecycle checks on device. */
function AppStateLog() {
  const [history, setHistory] = useState<string[]>([]);
  useAppStateEffect((state) => setHistory((current) => [...current, state]));
  return <Text>{`app state ${useAppState()}: ${history.join(" > ")}`}</Text>;
}

/** Read by screens to check that __root's providers wrap every navigator. */
export const LabName = createContext("missing");

export const Route = createRootRouteWithContext<{ lab: string }>()({
  // purchases — begin
  purchases: purchaseOptions,
  // purchases — end
  component: function Root() {
    return (
      <LabName.Provider value={Route.useRouteContext({ select: (context: { lab: string }) => context.lab }) as string}>
        <View layout={{ flex: 1 }}>
          <View layout={{ flex: 1 }}>
            <Outlet />
          </View>
          {/* The player slot keeps its own route and stack while the app navigates. */}
          <View layout={{ height: 150 }}>{Route.useSlots().player}</View>
          <AppStateLog />
        </View>
      </LabName.Provider>
    );
  },
  notFoundComponent: () => (
    <View layout={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <Text>Lab route not found</Text>
    </View>
  ),
});
