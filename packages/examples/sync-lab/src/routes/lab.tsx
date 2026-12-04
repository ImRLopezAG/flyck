import { NavigationIndependentTree } from "@react-navigation/core";
import { createFileRoute } from "nitro-router";
import { Lab } from "../LabApp";

export const Route = createFileRoute("/lab")({
  screen: { title: "Sync lab", headerShown: false },
  component: () => (
    <NavigationIndependentTree>
      <Lab />
    </NavigationIndependentTree>
  ),
});
