import { createFileRoute } from "nitro-router";
import { tabBar } from "../../tabBar";

// Three tabs, each with its own stack, a search tab, a Library tab hidden until Settings shows it,
// and the player slot above the tab bar on every tab. The bar's own options belong here: the bar
// reads them from whichever tab is focused.
export const Route = createFileRoute("/_authed/_tabs")({
  navigator: "tabs",
  accessory: "player",
  screenOptions: () => ({
    // iOS 26 shrinks the bar to the selected tab while the list scrolls down, and the player moves inline.
    tabBarMinimizeBehavior: "onScrollDown",
    // Android's label mode, picked in Settings.
    tabBarLabelVisibility: tabBar.labels,
  }),
});
