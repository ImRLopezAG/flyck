import { Popover } from "@flyck/ui/ios";
import { Button } from "@flyck/ui";
import { Text, View } from "nitro-ui-renderer";
import { useState } from "react";

export function PopoverDemo() {
  const [open, setOpen] = useState(false);
  return (
    <Popover
      open={open}
      onDismiss={() => setOpen(false)}
      content={
        <View layout={{ padding: 16 }}>
          <Text>Synced 2 minutes ago.</Text>
        </View>
      }
    >
      <Button title="Status" icon="info.circle" onPress={() => setOpen(true)} />
    </Popover>
  );
}
