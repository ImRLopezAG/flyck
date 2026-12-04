import { NavigationIndependentTree } from "@react-navigation/core";
import { createFileRoute } from "nitro-router";
import { Lab } from "../LabApp";

// The hand-wired tabs and player slot from the history-sync prototype, kept as the sync
// regression lab until the generated navigators cover tabs and slots.
export const Route = createFileRoute("/lab")({
  screen: { title: "Sync lab", headerShown: false },
  component: () => (
    <NavigationIndependentTree>
      <Lab />
    </NavigationIndependentTree>
  ),
});
