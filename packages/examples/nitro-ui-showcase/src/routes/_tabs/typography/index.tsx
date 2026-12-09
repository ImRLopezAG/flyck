import { createFileRoute } from "flyck";
import { TypographyScreen } from "../../../screens/TypographyScreen";

export const Route = createFileRoute("/_tabs/typography/")({
  screen: { headerShown: false },
  component: TypographyScreen,
});
