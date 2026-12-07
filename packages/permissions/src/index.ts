import "./augment";
// Must stay the first import: the plugin loads this module ahead of flyck/entry, and its
// imports reach router-core, whose serializer reads well-known symbols that Hermes lacks.
import "flyck";
import "./register";
import { PermissionGate } from "./gate";
import { configurePermissionRuntime } from "./runtime";
import { requirePermission } from "./require";

export { permissions, isAllowed } from "./api";
export type { PermissionName, PermissionStatus } from "./api";
export { usePermission, type UsePermission } from "./usePermission";
export { requirePermission, PermissionRequiredError, isPermissionRequired } from "./require";
export type { PermissionComponentProps } from "./gate";
export type { PermissionsPluginOptions } from "./plugin/permissions";

// Routes with `permissions` find their middleware and screen through this, so a router that
// never imports this module does not bundle the native permission code.
configurePermissionRuntime({
  middleware: requirePermission,
  gate: PermissionGate as never,
});
