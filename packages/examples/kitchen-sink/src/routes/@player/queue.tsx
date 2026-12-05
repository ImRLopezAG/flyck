import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useRouter } from "nitro-router";
import { Button, HStack } from "nitro-router/ui";
import { Text, View } from "nitro-ui-renderer";
import { queueQuery } from "../../queryClient";

// Navigating here with `slot: "player"` runs only this slot's loader; the main screen stays put.
export const Route = createFileRoute("/@player/queue")({
  screen: { headerShown: false },
  loader: ({ context }) => context.queryClient.ensureQueryData(queueQuery),
  component: function Queue() {
    const { data: tracks } = useSuspenseQuery(queueQuery);
    const router = useRouter();
    return (
      <View layout={{ flex: 1, padding: 12, gap: 4 }}>
        <HStack spacing={12} layout={{ alignItems: "center" }}>
          <Text layout={{ flex: 1 }}>{`Up next: ${tracks.map((track) => track.title).join(", ")}`}</Text>
          <Button title="Close" onPress={() => router.history.back()} />
        </HStack>
      </View>
    );
  },
});
