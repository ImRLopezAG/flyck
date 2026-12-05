import type { AnyRouter } from "@tanstack/router-core";
import type { ComponentType } from "react";
import type { AnyMiddleware } from "../middleware/createMiddleware";
import type { PermissionName, PermissionStatus } from "../specs/Permissions.nitro";

/** The error `requirePermission` throws, as the router's screens read it without loading the module. */
export interface MissingPermission extends Error {
  readonly permission: PermissionName;
  readonly status: PermissionStatus;
}

/** What `nitro-router/permissions` hands the router when an app imports it. */
export interface PermissionRuntime {
  middleware: (names: readonly PermissionName[]) => AnyMiddleware;
  gate: ComponentType<{
    router: AnyRouter;
    routeId: string;
    error: MissingPermission;
    component: ComponentType<never>;
  }>;
}

let runtime: PermissionRuntime | undefined;

/** Called by `nitro-router/permissions` when it loads, so routers need not bundle it themselves. */
export function configurePermissionRuntime(next: PermissionRuntime) {
  runtime = next;
}

export const permissionRuntime = () => runtime;

export const PERMISSION_ERROR_NAME = "PermissionRequiredError";

/** Whether `error` is the one `requirePermission` throws. */
export const isMissingPermission = (error: unknown): error is MissingPermission =>
  error instanceof Error && error.name === PERMISSION_ERROR_NAME;
