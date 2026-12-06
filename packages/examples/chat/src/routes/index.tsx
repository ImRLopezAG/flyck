import { createFileRoute, redirect } from "nitro-router";

// The app opens on the chat list; signed out, the list's guard sends it to login first.
export const Route = createFileRoute("/")({
  beforeLoad: () => {
    throw redirect({ to: "/chats", search: { q: undefined } });
  },
});
