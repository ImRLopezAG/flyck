import { useNavigate, useTabAccessoryPlacement } from "nitro-router";
import { Button } from "nitro-router/ui";
import { PlayerBar } from "../../../../PlayerBar";
import { Text } from "nitro-ui-renderer";

// The player slot before anything has played, as on a cold start.
export default function PlayerIdle() {
  const navigate = useNavigate();
  // Inline beside the minimised iOS 26 tab bar there is room for one line and an icon button.
  const inline = useTabAccessoryPlacement() === "inline";
  return (
    <PlayerBar>
      <Text layout={{ flex: 1 }} numberOfLines={1}>
        Nothing playing
      </Text>
      <Button
        title="Up next"
        icon="forward.fill"
        iconOnly={inline}
        ios={{ variant: "plain" }}
        android={{ variant: "text" }}
        onPress={() => void navigate({ to: "/queue", slot: "player" })}
      />
    </PlayerBar>
  );
}
