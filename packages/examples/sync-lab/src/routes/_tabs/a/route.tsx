import { createFileRoute } from "nitro-router";

export const Route = createFileRoute("/_tabs/a")({
  // The tab's own options are tab bar options; its badge comes from its screen options.
  screen: { title: "Inbox", tabBarBadge: 3 },
  // Defaults for every screen in the Inbox stack.
  screenOptions: { headerTintColor: 0xff8c00ff },
});
