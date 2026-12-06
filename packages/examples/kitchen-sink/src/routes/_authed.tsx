import { createFileRoute } from "flyck";
import { authMiddleware } from "../auth";

// Everything under this layout needs a signed-in user; the middleware redirects to login otherwise.
export const Route = createFileRoute("/_authed")({
  middleware: [authMiddleware],
});
