import { createContext } from "react";
import { createRootRouteWithContext, Outlet } from "nitro-router";
import { Text, View } from "nitro-ui-renderer";

/** Read by screens to check that __root's providers wrap every navigator. */
export const LabName = createContext("missing");

export const Route = createRootRouteWithContext<{ lab: string }>()({
  component: function Root() {
    return (
      <LabName.Provider value={Route.useRouteContext({ select: (context: { lab: string }) => context.lab }) as string}>
        <View layout={{ flex: 1 }}>
          <View layout={{ flex: 1 }}>
            <Outlet />
          </View>
          {/* The player slot keeps its own route and stack while the app navigates. */}
          <View layout={{ height: 150 }}>{Route.useSlots().player}</View>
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
