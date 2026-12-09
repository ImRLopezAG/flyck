import { createFileRoute } from "flyck";

// Three tabs, each with its own stack: Chats (a split view on large screens), Calls and Settings.
export const Route = createFileRoute("/_tabs")({
  navigator: "tabs",
});
