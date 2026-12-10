import { createFileRoute } from "flyck";
import { NotesScreen } from "../../../screens/SplitView";

export const Route = createFileRoute("/_tabs/split/")({
  screen: { title: "Notes" },
  component: NotesScreen,
});
