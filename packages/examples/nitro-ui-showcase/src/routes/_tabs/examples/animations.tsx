import { createFileRoute } from "flyck";
import { zoomBackTransition } from "nitro-ui-navigation";
import { AnimationsScreen } from "../../../screens/AnimationsScreen";

export const Route = createFileRoute("/_tabs/examples/animations")({
  screen: { title: "Animations", androidBackTransition: zoomBackTransition },
  component: AnimationsScreen,
});
