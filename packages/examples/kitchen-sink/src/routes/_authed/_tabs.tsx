import { createFileRoute } from "nitro-router";

// Three tabs, each with its own stack.
export const Route = createFileRoute("/_authed/_tabs")({
  navigator: "tabs",
});
