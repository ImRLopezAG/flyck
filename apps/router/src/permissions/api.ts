import { requestPermission as requestNotificationPermission } from "../notifications/index";
import type { Permissions, PermissionName, PermissionStatus } from "../specs/Permissions.nitro";
import { nativePermissions } from "./native";

export type { PermissionName, PermissionStatus };

function required(): Permissions {
  const native = nativePermissions();
  if (native === undefined) throw new Error("nitro-router: permissions need nitro-router's native module.");
  return native;
}

/** Whether the app may use what the permission guards: fully granted, or partly for `limited`. */
export const isAllowed = (status: PermissionStatus) => status === "granted" || status === "limited";

/** The permission's current status, without showing a prompt. */
async function check(name: PermissionName): Promise<PermissionStatus> {
  return required().check(name);
}

/**
 * Shows the system prompt when the permission is `undetermined` or `denied`, and resolves to its
 * status afterwards. A `blocked` or `granted` permission resolves at once: iOS asks only once, so
 * explain why before calling this, and send a blocked one to `openSettings()`. Notifications ask
 * through the notifications module, which also registers for push.
 */
async function request(name: PermissionName): Promise<PermissionStatus> {
  const native = required();
  const current = await native.check(name);
  if (current !== "undetermined" && current !== "denied") return current;
  if (name === "notifications") {
    await requestNotificationPermission();
    return native.check(name);
  }
  return native.request(name);
}

/** Opens the app's page in the system Settings, where a blocked permission can be changed. */
async function openSettings(): Promise<void> {
  await required().openSettings();
}

export const permissions = { check, request, openSettings };
