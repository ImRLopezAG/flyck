import { createFileRoute } from "flyck";
import { MaskedViewScreen } from "../../../screens/MaskedViewScreen";

export const Route = createFileRoute("/_tabs/examples/masked-view")({
  screen: { title: "Alpha masks" },
  component: MaskedViewScreen,
});
