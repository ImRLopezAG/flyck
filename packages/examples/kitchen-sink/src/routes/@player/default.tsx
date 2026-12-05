import { useNavigate } from "nitro-router";
import { Button, HStack } from "nitro-router/ui";
import { Text, View } from "nitro-ui-renderer";

// The player slot before anything has played, as on a cold start.
export default function PlayerIdle() {
  const navigate = useNavigate();
  return (
    <View layout={{ flex: 1, padding: 12, justifyContent: "center" }}>
      <HStack spacing={12} layout={{ alignItems: "center" }}>
        <Text layout={{ flex: 1 }}>Nothing playing</Text>
        <Button title="Up next" onPress={() => void navigate({ to: "/queue", slot: "player" })} />
      </HStack>
    </View>
  );
}
