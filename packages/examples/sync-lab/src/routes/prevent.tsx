import { NavigationIndependentTree } from "@react-navigation/core";
import { createFileRoute } from "flyck";
import { PreventLab } from "../PreventLab";

export const Route = createFileRoute("/prevent")({
  screen: { title: "Prevent remove", headerShown: false },
  component: () => (
    <NavigationIndependentTree>
      <PreventLab />
    </NavigationIndependentTree>
  ),
});
