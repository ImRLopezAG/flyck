import { createFileRoute } from "flyck";
import { Platform } from "nitro-ui-core";

export const Route = createFileRoute("/settings/studio")({
  navigator: "tabs",
  tabOrder: ["form", "assistant", "library"],
  screenOptions:
    Platform.OS === "ios" ? { tabBarMinimizeBehavior: "onScrollDown" } : { tabBarLabelVisibility: "labeled" },
});
