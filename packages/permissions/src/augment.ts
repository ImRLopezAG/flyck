import type { ComponentType } from "react";
declare module "@tanstack/router-core" {
  interface UpdatableRouteOptionsExtensions {
    // permissions — begin
    /**
     * Permissions this route needs. They are checked in a middleware step after the route's own
     * `middleware` and before its `beforeLoad` and loaders; while one is missing, the route shows
     * its `permissionComponent` instead of its screen.
     */
    permissions?: readonly import("./specs/Permissions.nitro").PermissionName[];
    /**
     * The screen for a missing permission: explain why it is needed, then call `request()` from a
     * button, since iOS asks only once. The closest one above wins; the default names the
     * permission and offers a button. A `blocked` permission offers `openSettings()`.
     */
    permissionComponent?: ComponentType<import("./gate").PermissionComponentProps>;
    // permissions — end
  }
}
