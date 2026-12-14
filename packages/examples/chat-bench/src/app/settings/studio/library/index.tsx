import { createFileRoute } from "flyck";
import { Library } from "../../../../experiences/native/Library";

export const Route = createFileRoute("/settings/studio/library/")({
  screen: { title: "Library", headerLeftItems: [{ title: "Settings", to: "/settings" }] },
  component: Library,
});
