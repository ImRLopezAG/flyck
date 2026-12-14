import { createFileRoute } from "flyck";
import { TailwindForm, StyleXForm } from "../../../../experiences/form";
import { StylePreview } from "../../../../experiences/native/StylePreview";

export const Route = createFileRoute("/settings/studio/form/")({
  keyboard: { avoid: "inset" },
  screen: { title: "Form" },
  component: () => <StylePreview tailwind={TailwindForm} stylex={StyleXForm} />,
});
