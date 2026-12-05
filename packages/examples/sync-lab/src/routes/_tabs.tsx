import { createFileRoute } from "nitro-router";

// Two tabs, each with its own stack: Inbox is a stack, Library a split view. The player slot
// sits above the tab bar on both.
export const Route = createFileRoute("/_tabs")({
  navigator: "tabs",
  accessory: "player",
});
