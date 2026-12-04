import { createFileRoute } from "nitro-router";

// A split view: the list is the sidebar, an item is the detail, stacked over it at compact width.
export const Route = createFileRoute("/_tabs/b")({
  navigator: "split",
  screen: { title: "Library" },
});
