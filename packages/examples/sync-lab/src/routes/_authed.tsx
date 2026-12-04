import { createFileRoute } from "nitro-router";
import { authMiddleware } from "../auth";

// Everything under this layout needs a signed-in user.
export const Route = createFileRoute("/_authed")({
  middleware: [authMiddleware],
});
