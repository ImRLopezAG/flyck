import { createFileRoute } from "nitro-router";

export const Route = createFileRoute("/_authed/_tabs/explore")({
  screen: { title: "Explore", tabBarBadge: 6 },
});
