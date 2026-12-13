import { createFileRoute } from "flyck";
import { signedIn } from "../modules/helpers/guard";

// Settings: a modal with its own stack, so each section pushes inside the modal.
export const Route = createFileRoute("/settings")({
  middleware: [signedIn],
  presentation: "modal",
  navigator: "stack",
});
