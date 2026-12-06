import { useNavigate } from "nitro-router";
import { Button } from "nitro-router/ui";
import { Text } from "../../../../components/Text";
import { PlayerBar } from "../../../../PlayerBar";

// The player slot before anything has played, as on a cold start.
export default function PlayerIdle() {
  const navigate = useNavigate();
  return (
    <PlayerBar>
      <Text layout={{ flex: 1 }}>Nothing playing</Text>
      <Button
        title="Up next"
        ios={{ variant: "plain" }}
        android={{ variant: "text" }}
        onPress={() => void navigate({ to: "/queue", slot: "player" })}
      />
    </PlayerBar>
  );
}
