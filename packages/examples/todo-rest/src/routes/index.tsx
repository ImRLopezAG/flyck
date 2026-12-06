import { Platform } from "nitro-ui-core";
import { createFileRoute } from "nitro-router";
import { TodoList } from "../TodoList";
import { todos } from "../todos";

// The todo list, from a plain REST server. Changes made offline wait in the queue and are sent
// once the network is back. The cart opens the shopping list.
export const Route = createFileRoute("/")({
  screen: ({ theme }) => ({
    title: "Todos",
    // The grouped grey fills the whole screen on iOS. Android's Form paints `surface`, which is `background` there.
    contentBackgroundColor: Platform.OS === "ios" ? theme?.colors.card : theme?.colors.background,
    // Material 3: the bar at rest is the same surface as the page.
    ...(Platform.OS === "ios" ? {} : { headerBackgroundColor: theme?.colors.background }),
    headerLargeTitle: true,
    headerRightItems: [{ title: "Shopping", icon: "cart", android: { icon: "ic_cart" }, to: "/shopping" }],
  }),
  keyboard: { avoid: "inset", dismissOnScroll: "interactive" },
  component: () => <TodoList source={todos} />,
});
