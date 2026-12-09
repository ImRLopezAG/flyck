import { createFileRoute } from "flyck";

// Upstream's bottom tabs: the examples stack, typography on its own, and a split view.
export const Route = createFileRoute("/_tabs")({
  navigator: "tabs",
});
