import { createFileRoute } from "nitro-router";
import { requireAuth } from "nitro-router/auth";

// Chats and Settings, each a tab with its own stack, behind sign-in.
export const Route = createFileRoute("/_authed")({
  navigator: "tabs",
  middleware: [requireAuth({ redirectTo: "/login" })],
});
