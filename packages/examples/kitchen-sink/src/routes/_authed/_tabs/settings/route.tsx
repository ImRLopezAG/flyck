import { createFileRoute } from "nitro-router";

export const Route = createFileRoute("/_authed/_tabs/settings")({
  screen: { title: "Settings" },
});
