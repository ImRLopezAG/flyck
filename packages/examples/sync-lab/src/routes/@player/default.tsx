import { useNavigate } from "nitro-router";
import { Text, View } from "nitro-ui-renderer";
import { Button } from "../../components/Button";

// The player slot when its location matches none of its routes, as on a cold start.
export default function PlayerDefault() {
  const navigate = useNavigate();
  return (
    <View layout={{ flex: 1, padding: 12 }}>
      <Text>Player: nothing playing</Text>
      <Button label="Open queue" onPress={() => void navigate({ to: "/queue", slot: "player" })} />
    </View>
  );
}
