import { createFileRoute } from "flyck";
import { AppearanceScreen } from "../../../screens/AppearanceScreen";

export const Route = createFileRoute("/_tabs/examples/appearance")({
  screen: { title: "Appearance" },
  component: AppearanceScreen,
});
