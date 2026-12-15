import { defineExtension } from "flyck/kit";
import { createNativeNotificationEvents } from "./native";
import {
  connectNotificationRouting,
  deliverForegroundNotification,
  setNotificationEvents,
  handleNotificationAction,
} from "./routing";

defineExtension({
  name: "@flyck/notifications",
  routeOptions: ["notification"],
  rootOptions: ["notification"],
  connect: (router, { slot }) => (slot === undefined ? connectNotificationRouting(router as never) : undefined),
  services: { notificationAction: handleNotificationAction, notificationForeground: deliverForegroundNotification },
  bootstrap: () => setNotificationEvents(createNativeNotificationEvents()),
});
