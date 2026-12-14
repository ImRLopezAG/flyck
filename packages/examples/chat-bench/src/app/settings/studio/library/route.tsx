import { createFileRoute } from "flyck";
import { tabIcon } from "../../../modules/helpers/tab-icon";

export const Route = createFileRoute("/settings/studio/library")({
  screen: () => ({ title: "Library", tabBarIcon: tabIcon("square.grid.2x2", "ic_grid_view") }),
});
