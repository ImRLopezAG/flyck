import { createFileRoute } from "flyck";
import { PlatformScreen } from "../../../screens/PlatformScreen";

export const Route = createFileRoute("/_tabs/examples/nested-modal-platform")({
  screen: { title: "Platform select" },
  component: PlatformScreen,
});
