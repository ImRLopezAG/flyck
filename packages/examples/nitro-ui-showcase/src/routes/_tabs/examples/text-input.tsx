import { createFileRoute } from "flyck";
import { TextInputScreen } from "../../../screens/TextInputScreen";

export const Route = createFileRoute("/_tabs/examples/text-input")({
  screen: { title: "Text Input" },
  component: TextInputScreen,
});
