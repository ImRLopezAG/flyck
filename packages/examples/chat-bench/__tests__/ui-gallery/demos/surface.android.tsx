import { Surface } from "@flyck/ui/android";
import { VStack } from "@flyck/ui";
import { Text } from "nitro-ui-renderer";

export function SurfaceDemo() {
  return (
    <VStack spacing={12}>
      <Surface radius={16} elevation={2}>
        <Text layout={{ padding: 16 }}>Raised surface</Text>
      </Surface>
      <Surface radius={16} borderColor="#C4C4C8">
        <Text layout={{ padding: 16 }}>Outlined surface</Text>
      </Surface>
    </VStack>
  );
}
