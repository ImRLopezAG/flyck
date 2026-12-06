import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, useRouter, useTabAccessoryPlacement, useTheme } from "nitro-router";
import { Button } from "nitro-router/ui";
import { PlayerBar } from "../../../../PlayerBar";
import { queueQuery } from "../../../../queryClient";
import { Text } from "nitro-ui-renderer";

// Navigating here with `slot: "player"` runs only this slot's loader; the main screen stays put.
export const Route = createFileRoute("/_authed/_tabs/@player/queue")({
  screen: { headerShown: false },
  loader: ({ context }) => context.queryClient.ensureQueryData(queueQuery),
  component: function Queue() {
    const { data: tracks } = useSuspenseQuery(queueQuery);
    const router = useRouter();
    // The label follows the scheme, so it reads on the accessory glass in light and dark.
    const { colors } = useTheme();
    const inline = useTabAccessoryPlacement() === "inline";
    return (
      <PlayerBar>
        <Text
          color={colors.text}
          layout={{ flex: 1 }}
          numberOfLines={1}
        >{`Up next: ${tracks.map((track) => track.title).join(", ")}`}</Text>
        <Button
          title="Close"
          icon="xmark"
          iconOnly={inline}
          ios={{ variant: "plain" }}
          android={{ variant: "text" }}
          onPress={() => router.history.back()}
        />
      </PlayerBar>
    );
  },
});
