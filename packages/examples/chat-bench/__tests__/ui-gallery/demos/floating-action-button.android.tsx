import { FloatingActionButton } from "@flyck/ui/android";
import { HStack } from "@flyck/ui";

export function FloatingActionButtonDemo() {
  return (
    <HStack spacing={16}>
      <FloatingActionButton icon="add" accessibilityLabel="New chat" size="small" />
      <FloatingActionButton icon="edit" accessibilityLabel="Compose" />
      <FloatingActionButton icon="chat" text="New chat" />
    </HStack>
  );
}
