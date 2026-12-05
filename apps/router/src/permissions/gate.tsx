import type { AnyRouter } from "@tanstack/router-core";
import { createElement, useCallback, useEffect, useRef, type ComponentType } from "react";
import { isAllowed, permissions, type PermissionName, type PermissionStatus } from "./api";
import type { PermissionRequiredError } from "./require";
import { usePermission } from "./usePermission";

/** What a route's `permissionComponent` receives. */
export interface PermissionComponentProps {
  /** The first permission the route is missing. */
  permission: PermissionName;
  /** Its current status, kept fresh while the screen shows, including after a trip to Settings. */
  status: PermissionStatus;
  /**
   * Shows the system prompt and resolves to the answer. iOS asks only once, so explain first and
   * call this from a button. When the answer grants it, the route loads in place of this screen.
   */
  request: () => Promise<PermissionStatus>;
  /** Opens the app's page in the system Settings, for a `blocked` permission. */
  openSettings: () => Promise<void>;
}

/**
 * The screen a route shows in place of itself while a permission is missing. Once the status
 * allows it, only this route's match reloads, so its `beforeLoad` and loaders run and its screen
 * replaces this one; other screens in the stack keep their data.
 */
export function PermissionGate({
  router,
  routeId,
  error,
  component,
}: {
  router: AnyRouter;
  routeId: string;
  error: PermissionRequiredError;
  component: ComponentType<PermissionComponentProps>;
}) {
  const { status, request: ask } = usePermission(error.permission, error.status);
  const reloaded = useRef(false);
  const reload = useCallback(() => {
    if (reloaded.current) return;
    reloaded.current = true;
    void router.invalidate({ filter: (match) => match.routeId === routeId });
  }, [router, routeId]);
  // The answer to a prompt reloads at once; a grant made in Settings arrives as a status change.
  const request = useCallback(async () => {
    const answer = await ask();
    if (isAllowed(answer)) reload();
    return answer;
  }, [ask, reload]);
  useEffect(() => {
    if (isAllowed(status)) reload();
  }, [status, reload]);
  return createElement(component, {
    permission: error.permission,
    status,
    request,
    openSettings: permissions.openSettings,
  });
}
