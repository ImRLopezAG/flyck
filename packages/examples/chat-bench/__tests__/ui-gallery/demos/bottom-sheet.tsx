import { BottomSheet, Button, Switch, VStack } from "@flyck/ui";
import { Text } from "nitro-ui-renderer";
import { useState } from "react";

export function BottomSheetDemo() {
  const [open, setOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  return (
    <>
      <Button title="Show sheet" onPress={() => setOpen(true)} />
      <BottomSheet open={open} onDismiss={() => setOpen(false)} ios={{ detents: ["medium"] }}>
        <VStack spacing={16} layout={{ padding: 24 }}>
          <Text fontSize={20}>Notifications</Text>
          <Switch title="Mute this chat" value={muted} onChange={setMuted} />
        </VStack>
      </BottomSheet>
    </>
  );
}
