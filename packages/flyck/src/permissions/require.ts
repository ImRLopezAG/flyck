import { createMiddleware } from "../middleware/createMiddleware";
import { isAllowed, permissions, type PermissionName, type PermissionStatus } from "./api";
import { isMissingPermission, PERMISSION_ERROR_NAME } from "./runtime";

/** Thrown by `requirePermission` for the first permission the route is missing. */
export class PermissionRequiredError extends Error {
  readonly permission: PermissionName;
  readonly status: PermissionStatus;
  constructor(permission: PermissionName, status: PermissionStatus) {
    super(`The "${permission}" permission is ${status}.`);
    this.name = PERMISSION_ERROR_NAME;
    this.permission = permission;
    this.status = status;
  }
}

export const isPermissionRequired = isMissingPermission as (error: unknown) => error is PermissionRequiredError;

/**
 * Middleware for routes that need permissions. The first missing one stops the chain before the
 * route's `beforeLoad` and loaders run, and the route shows its `permissionComponent` in place of
 * its screen. A route's `permissions` option adds this after the route's own `middleware`.
 */
export function requirePermission(names: readonly PermissionName[]) {
  return createMiddleware().handler(async ({ next }) => {
    for (const name of names) {
      const status = await permissions.check(name);
      if (!isAllowed(status)) throw new PermissionRequiredError(name, status);
    }
    return next();
  });
}
