import { createFileRoute } from "nitro-router";

// Three tabs, each with its own stack, and the player slot above the tab bar on every tab.
export const Route = createFileRoute("/_authed/_tabs")({
  navigator: "tabs",
  accessory: "player",
});
