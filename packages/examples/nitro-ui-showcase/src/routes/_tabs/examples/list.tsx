import { createFileRoute } from "flyck";
import { ListScreen } from "../../../screens/ListScreen";

export const Route = createFileRoute("/_tabs/examples/list")({
  screen: { title: "Native List" },
  component: ListScreen,
});
