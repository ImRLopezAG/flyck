import { createFileRoute } from "flyck";
import { TypographyScreen } from "../../../screens/TypographyScreen";

export const Route = createFileRoute("/_tabs/examples/typography")({
  screen: { title: "Typography" },
  component: TypographyScreen,
});
