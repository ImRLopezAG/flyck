import { createFileRoute } from "nitro-router";
import { tabIcon } from "../../../../tabIcon";

export const Route = createFileRoute("/_authed/_tabs/notes")({
  screen: () => ({ title: "Notes", tabBarIcon: tabIcon("note.text", "ic_tab_notes") }),
});
