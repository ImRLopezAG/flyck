import { createFileRoute } from "flyck";
import { ModalActions, validateDepth } from "../../../components/ModalActions";

// Three detents, opening at the middle one, with a grabber and rounder corners.
export const Route = createFileRoute("/_tabs/examples/sheet-options")({
  presentation: "sheet",
  validateSearch: validateDepth,
  sheet: { detents: [0.3, 0.6, 1], initialDetent: 0.6, grabber: true, cornerRadius: 16, param: false },
  screen: { title: "Sheet options" },
  component: function SheetOptions() {
    return <ModalActions depth={Route.useSearch().depth} />;
  },
});
