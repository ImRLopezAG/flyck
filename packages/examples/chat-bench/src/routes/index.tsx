import { createFileRoute, redirect } from "flyck";

// The app opens on the chat list.
export const Route = createFileRoute("/")({
  beforeLoad: () => {
    throw redirect({ to: "/chats" });
  },
});
