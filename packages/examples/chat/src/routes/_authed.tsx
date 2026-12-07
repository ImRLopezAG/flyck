import { createFileRoute } from "flyck";
import { requireAuth } from "@flyck/auth";

// Chats and Settings, each a tab with its own stack, behind sign-in.
export const Route = createFileRoute("/_authed")({
  navigator: "tabs",
  middleware: [requireAuth({ redirectTo: "/login" })],
});
