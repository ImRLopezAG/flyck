import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, Link, Outlet } from "nitro-router";
import { Text, View } from "nitro-ui-renderer";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: function Root() {
    const { queryClient } = Route.useRouteContext();
    return (
      <QueryClientProvider client={queryClient}>
        <View layout={{ flex: 1 }}>
          <View layout={{ flex: 1 }}>
            <Outlet />
          </View>
          {/* The mini player: a slot with its own routes and stack, untouched by main navigation. */}
          <View layout={{ height: 120 }}>{Route.useSlots().player}</View>
        </View>
      </QueryClientProvider>
    );
  },
  toast: ({ theme }) => ({
    maxVisible: 3,
    style: { backgroundColor: theme?.colorScheme === "dark" ? "#2c2c2e" : "#323232" },
  }),
  notFoundComponent: () => (
    <View layout={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 12 }}>
      <Text fontSize={20}>Nothing here</Text>
      <Text>This screen doesn't exist on this device.</Text>
      <Link to="/notes">
        <Text>Back to notes</Text>
      </Link>
    </View>
  ),
});
