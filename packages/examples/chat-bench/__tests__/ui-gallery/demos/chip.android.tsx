import { Chip } from "@flyck/ui/android";
import { FlowRow } from "@flyck/ui";
import { useState } from "react";

export function ChipDemo() {
  const [unread, setUnread] = useState(true);
  return (
    <FlowRow spacing={8}>
      <Chip label="Unread" variant="filter" selected={unread} onPress={() => setUnread(!unread)} />
      <Chip label="Add event" variant="assist" icon="event" />
      <Chip label="maya@example.com" variant="input" onClose={() => {}} />
      <Chip label="Reply later" variant="suggestion" />
    </FlowRow>
  );
}
