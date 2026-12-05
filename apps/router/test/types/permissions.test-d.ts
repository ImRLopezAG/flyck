import { expectTypeOf, test } from "vite-plus/test";
import { createRootRoute } from "../../src/index";
import {
  permissions,
  requirePermission,
  usePermission,
  type PermissionComponentProps,
  type PermissionName,
  type PermissionStatus,
} from "../../src/permissions/index";

test("permission names and statuses are checked", () => {
  expectTypeOf(permissions.check).parameter(0).toEqualTypeOf<PermissionName>();
  expectTypeOf(permissions.request).returns.resolves.toEqualTypeOf<PermissionStatus>();
  expectTypeOf(usePermission("camera")).toEqualTypeOf<{
    status: PermissionStatus;
    request: () => Promise<PermissionStatus>;
  }>();
  // @ts-expect-error: unknown permission
  void permissions.check("bluetooth");
  // @ts-expect-error: unknown permission
  requirePermission(["camera", "bluetooth"]);
});

test("a route's permissions and permissionComponent are typed", () => {
  createRootRoute({});
  expectTypeOf<PermissionComponentProps>().toEqualTypeOf<{
    permission: PermissionName;
    status: PermissionStatus;
    request: () => Promise<PermissionStatus>;
    openSettings: () => Promise<void>;
  }>();
});
