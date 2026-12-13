import { Card, VStack } from "@flyck/ui";
import { Text } from "nitro-ui-renderer";

export function CardDemo() {
  return (
    <VStack spacing={12}>
      <Card title="Storage" onPress={() => console.log("storage")}>
        <Text fontSize={15}>38.2 GB of 128 GB used</Text>
      </Card>
      <Card title="Backups" android={{ variant: "filled" }}>
        <Text fontSize={15}>Last backup today at 08:57</Text>
      </Card>
      <Card android={{ variant: "outlined" }}>
        <Text fontSize={15}>A card without a title</Text>
      </Card>
    </VStack>
  );
}
