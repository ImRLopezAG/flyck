import { createFileRoute } from "flyck";

// Settings: a modal with its own stack, so each section pushes inside the modal.
export const Route = createFileRoute("/settings")({
  presentation: "modal",
  navigator: "stack",
});
