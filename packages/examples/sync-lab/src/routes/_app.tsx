import { createFileRoute } from "flyck";
import { requireEntitlement } from "@flyck/purchases";
export const Route = createFileRoute("/_app")({
  middleware: [requireEntitlement("pro", { redirectTo: "/paywall", presentation: "modal" })],
});
