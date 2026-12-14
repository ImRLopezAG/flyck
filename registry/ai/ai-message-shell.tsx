import type { ReactNode } from "react";
import { Bubble, type BubbleProps } from "./ai-bubble";
import { Copy } from "./ai-common";
import { Row, Stack } from "./layout";

export function Message({
  avatar,
  sender,
  actions,
  metadata,
  ...bubble
}: BubbleProps & {
  avatar?: ReactNode;
  sender?: string;
  actions?: ReactNode;
  metadata?: ReactNode;
}) {
  return (
    <Row layout={{ alignItems: "flex-start", flexDirection: bubble.outgoing ? "row-reverse" : "row" }}>
      {avatar}
      <Stack layout={{ flex: 1, alignItems: bubble.outgoing ? "flex-end" : "flex-start", gap: 2 }}>
        {sender && !bubble.grouped && <Copy muted>{sender}</Copy>}
        <Bubble {...bubble} />
        {metadata}
        {actions}
      </Stack>
    </Row>
  );
}
