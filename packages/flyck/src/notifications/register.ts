import { defineExtension } from "../extensions";
import { createNativeNotificationEvents } from "./native";
import { connectNotificationRouting, setNotificationEvents } from "./routing";

defineExtension({
  name: "@flyck/notifications",
  routeOptions: ["notification"],
  rootOptions: ["notification"],
  connect: (router, { slot }) => (slot === undefined ? connectNotificationRouting(router as never) : undefined),
  bootstrap: () => setNotificationEvents(createNativeNotificationEvents()),
});
