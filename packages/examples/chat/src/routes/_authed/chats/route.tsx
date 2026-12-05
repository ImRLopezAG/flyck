import { createFileRoute } from "nitro-router";

export const Route = createFileRoute("/_authed/chats")({
  screen: { title: "Chats" },
});
