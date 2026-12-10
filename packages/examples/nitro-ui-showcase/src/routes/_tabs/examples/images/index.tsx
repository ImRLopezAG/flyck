import { createFileRoute } from "flyck";
import { ImagesScreen } from "../../../../screens/ImagesScreen";

export const Route = createFileRoute("/_tabs/examples/images/")({
  screen: { title: "Images" },
  component: ImagesScreen,
});
