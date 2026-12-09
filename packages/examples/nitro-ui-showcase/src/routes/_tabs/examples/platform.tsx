import { createFileRoute } from "flyck";
import { PlatformScreen } from "../../../screens/PlatformScreen";

export const Route = createFileRoute("/_tabs/examples/platform")({
  screen: { title: "Platform select" },
  component: PlatformScreen,
});
