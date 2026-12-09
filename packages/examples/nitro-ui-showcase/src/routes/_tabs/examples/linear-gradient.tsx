import { createFileRoute } from "flyck";
import { LinearGradientScreen } from "../../../screens/LinearGradientScreen";

export const Route = createFileRoute("/_tabs/examples/linear-gradient")({
  screen: { title: "Linear gradients" },
  component: LinearGradientScreen,
});
