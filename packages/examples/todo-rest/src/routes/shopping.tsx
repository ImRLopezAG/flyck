import { Platform } from "nitro-ui-core";
import { createFileRoute } from "nitro-router";
import { shopping } from "../shopping";
import { TodoList } from "../TodoList";

// The shopping list is kept on the device first and sent to the same server through the outbox,
// so it is always there and every edit shows at once, online or not.
export const Route = createFileRoute("/shopping")({
  screen: ({ theme }) => ({
    title: "Shopping",
    contentBackgroundColor: Platform.OS === "ios" ? theme?.colors.card : theme?.colors.background,
    ...(Platform.OS === "ios" ? {} : { headerBackgroundColor: theme?.colors.background }),
    headerLargeTitle: true,
  }),
  keyboard: { avoid: "inset", dismissOnScroll: "interactive" },
  component: () => (
    <TodoList source={shopping} footer="Kept on this device and sent to the server whenever you are online." />
  ),
});
