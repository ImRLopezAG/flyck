import { createFileRoute } from "flyck";
import { ModalActions, validateDepth } from "../../../components/ModalActions";

export const Route = createFileRoute("/_tabs/examples/modal")({
  presentation: "modal",
  validateSearch: validateDepth,
  screen: { title: "Modal" },
  component: function Modal() {
    return <ModalActions depth={Route.useSearch().depth} />;
  },
});
