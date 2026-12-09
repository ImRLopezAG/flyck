import { createFileRoute } from "flyck";
import { ScrollViewScreen } from "../../../screens/ScrollViewScreen";

// The scroll view example again, in a sheet that rests at half height or full height.
export const Route = createFileRoute("/_tabs/examples/scroll-view-sheet")({
  presentation: "sheet",
  sheet: { detents: [0.5, 1], grabber: true },
  screen: { title: "Scroll view in a sheet" },
  component: ScrollViewScreen,
});
