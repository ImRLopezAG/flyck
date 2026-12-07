import { type SetupStep, provideNotificationIcon } from "flyck/cli-kit";
import { applyNotifications, doctorNotifications, readNotificationsEntry } from "./notifications";
provideNotificationIcon((root) => readNotificationsEntry(root)?.icon);
export const setup: readonly SetupStep[] = [{ name: "notifications", after: ["activity"], run: applyNotifications }];
export const doctor = [doctorNotifications];
export const defaultPlugin = "@flyck/notifications/plugin";
