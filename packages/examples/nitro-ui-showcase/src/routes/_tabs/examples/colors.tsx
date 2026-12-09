import { createFileRoute } from "flyck";
import { ColorsScreen } from "../../../screens/ColorsScreen";

export const Route = createFileRoute("/_tabs/examples/colors")({
  screen: { title: "Colors", headerTintColor: "#e5484d" },
  component: ColorsScreen,
});
