import { type SetupStep, provideNotificationIcon } from "flyck/cli-kit";
import { knownOwnedBlocks, type CliModule } from "flyck/cli-kit";
import { applyNotifications, doctorNotifications, readNotificationsEntry } from "./notifications";
provideNotificationIcon((root) => readNotificationsEntry(root)?.icon);
export const setup: readonly SetupStep[] = [{ name: "notifications", after: ["activity"], run: applyNotifications }];
export const doctor = [doctorNotifications];
export const defaultPlugin = "@flyck/notifications/plugin";

/** The manifest blocks and Info.plist entries setup writes for this package. */
export const generated: CliModule["generated"] = (root) => knownOwnedBlocks(root)["@flyck/notifications"] ?? [];
