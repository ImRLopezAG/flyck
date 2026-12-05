import { createFileRoute } from "nitro-router";
import { requireEntitlement } from "nitro-router/purchases";
export const Route = createFileRoute("/_app")({
  middleware: [requireEntitlement("pro", { redirectTo: "/paywall", presentation: "modal" })],
});
