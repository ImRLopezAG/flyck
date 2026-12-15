import { useState } from "react";
import { Button, InputRegion, Label, VStack } from "../src/index";

/** Drag the sample into the inbox, or use the same action by button or shortcut. */
export function TransferProbe() {
  const sample = "Review the tablet layout";
  const [hovered, setHovered] = useState(false);
  const [inbox, setInbox] = useState("");
  const copy = () => setInbox(sample);
  return (
    <VStack spacing={12}>
      <InputRegion dragText={sample} layout={{ padding: 16 }}>
        <Label title={sample} />
      </InputRegion>
      <InputRegion
        layout={{ padding: 16 }}
        onHoverChange={setHovered}
        onDropText={setInbox}
        shortcuts={[{ key: "i", shift: true, onPress: copy }]}
      >
        <Label title={hovered ? "Inbox · Drop text here" : "Inbox"} />
        <Label title={inbox || "Empty"} />
      </InputRegion>
      <Button title="Copy sample to inbox" onPress={copy} />
      <Button title="Clear inbox" onPress={() => setInbox("")} />
    </VStack>
  );
}
