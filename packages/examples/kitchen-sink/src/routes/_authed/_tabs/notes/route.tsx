import { createFileRoute } from "nitro-router";

export const Route = createFileRoute("/_authed/_tabs/notes")({
  screen: { title: "Notes" },
});
