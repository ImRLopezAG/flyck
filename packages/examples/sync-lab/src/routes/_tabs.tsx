import { createFileRoute } from "nitro-router";

// Two tabs, each with its own stack: Inbox is a stack, Library a split view.
export const Route = createFileRoute("/_tabs")({
  navigator: "tabs",
});
