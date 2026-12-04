import { createFileRoute } from "nitro-router";

export const Route = createFileRoute("/_tabs/a")({
  screen: { title: "Inbox" },
});
