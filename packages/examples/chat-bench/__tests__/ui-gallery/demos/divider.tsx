import { Divider, HStack, VStack } from "@flyck/ui";
import { Text } from "nitro-ui-renderer";

export function DividerDemo() {
  return (
    <VStack spacing={12}>
      <Text fontSize={17}>Inbox</Text>
      <Divider />
      <Text fontSize={17}>Archive</Text>
      <Divider />
      <HStack spacing={12} layout={{ height: 24, alignItems: "center" }}>
        <Text>Photos</Text>
        <Divider vertical />
        <Text>Files</Text>
        <Divider vertical />
        <Text>Links</Text>
      </HStack>
    </VStack>
  );
}
