import { createFileRoute } from "flyck";

// Five tabs, each with its own stack: Updates, Calls, Communities, Chats and You. The app
// opens on Chats. iOS 26 draws the bar in Liquid Glass and shrinks it while a list scrolls.
export const Route = createFileRoute("/_tabs")({
  navigator: "tabs",
  tabOrder: ["updates", "calls", "communities", "chats", "you"],
  screenOptions: { tabBarMinimizeBehavior: "onScrollDown" },
});
