import { createFileRoute } from "nitro-router";
import { tabLab } from "../tabLab";

// Two tabs, each with its own stack: Inbox is a stack, Library a split view. A third, Lab, stays
// hidden until the tab lab shows it. The player slot sits above the tab bar on every tab.
export const Route = createFileRoute("/_tabs")({
  navigator: "tabs",
  accessory: "player",
  // The bar's own options, read from the focused tab, so they belong on the layout.
  screenOptions: () => ({ tabBarLabelVisibility: tabLab.labels, tabBarMinimizeBehavior: tabLab.minimize }),
});
