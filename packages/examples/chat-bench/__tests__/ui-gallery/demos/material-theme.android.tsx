import { Card, Chip, MaterialTheme } from "@flyck/ui/android";
import { VStack } from "@flyck/ui";
import { Text } from "nitro-ui-renderer";

export function MaterialThemeDemo() {
  return (
    <MaterialTheme colors={{ primary: "#7C3AED", surfaceContainer: "#EDE9FE" }} shapes={{ small: 4, medium: 24 }}>
      <VStack spacing={12}>
        <Card variant="filled">
          <Text fontSize={17} layout={{ padding: 16 }}>
            A card in the theme's surface container
          </Text>
        </Card>
        <Chip label="Themed chip" variant="filter" selected />
      </VStack>
    </MaterialTheme>
  );
}
