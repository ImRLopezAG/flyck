import { createFileRoute } from "flyck";
import { ScrollViewScreen } from "../../../screens/ScrollViewScreen";

export const Route = createFileRoute("/_tabs/examples/scroll-view")({
  screen: { title: "Scroll view" },
  component: ScrollViewScreen,
});
