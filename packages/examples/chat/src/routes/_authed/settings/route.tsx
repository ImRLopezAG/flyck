import { createFileRoute } from "nitro-router";

export const Route = createFileRoute("/_authed/settings")({
  screen: { title: "Settings" },
});
