import { createFileRoute } from "flyck";
import { ShadowsScreen } from "../../../screens/ShadowsScreen";

export const Route = createFileRoute("/_tabs/examples/shadows")({
  screen: { title: "Shadows" },
  component: ShadowsScreen,
});
