import { createFileRoute } from "nitro-router";

// The search tab: iOS 18 and later show it as the round search button at the end of the bar, with
// the system's title and icon; Android shows a Search tab with Material's search icon.
export const Route = createFileRoute("/_authed/_tabs/search")({
  screen: { title: "Search", tabRole: "search" },
});
