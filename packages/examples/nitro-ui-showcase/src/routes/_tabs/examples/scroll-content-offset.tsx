import { createFileRoute } from "flyck";
import { ScrollContentOffsetScreen } from "../../../screens/ScrollContentOffsetScreen";

export const Route = createFileRoute("/_tabs/examples/scroll-content-offset")({
  screen: { title: "Scroll content offsets" },
  component: ScrollContentOffsetScreen,
});
