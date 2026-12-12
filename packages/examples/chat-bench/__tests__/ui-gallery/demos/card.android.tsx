import { Card } from "@flyck/ui/android";
import { VStack } from "@flyck/ui";
import { Text } from "nitro-ui-renderer";

export function CardDemo() {
  return (
    <VStack spacing={12}>
      {(["elevated", "filled", "outlined"] as const).map((variant) => (
        <Card key={variant} variant={variant} onPress={() => console.log(variant)}>
          <Text fontSize={17} layout={{ padding: 16 }}>
            {`${variant[0]!.toUpperCase()}${variant.slice(1)} card`}
          </Text>
        </Card>
      ))}
    </VStack>
  );
}
