import { createFileRoute } from "flyck";
import { TailwindChat, StyleXChat } from "../../../../experiences/chat";
import { StylePreview } from "../../../../experiences/native/StylePreview";

export const Route = createFileRoute("/settings/studio/assistant/")({
  screen: { title: "Assistant", headerLeftItems: [{ title: "Settings", to: "/settings" }] },
  component: () => <StylePreview tailwind={TailwindChat} stylex={StyleXChat} />,
});
