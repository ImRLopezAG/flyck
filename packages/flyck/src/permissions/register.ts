import { createElement } from "react";
import { defineExtension } from "../extensions";
import { isMissingPermission, permissionRuntime } from "./runtime";
import { PermissionGate } from "./gate";
import { requirePermission } from "./require";
import { DefaultPermission } from "./DefaultPermission";

defineExtension({
  name: "@flyck/permissions",
  routeOptions: ["permissions", "permissionComponent"],
  rootOptions: ["permissions", "permissionComponent"],
  gates: [
    {
      phase: "final",
      middleware(options) {
        const needed = options.permissions;
        if (needed === undefined || needed.length === 0) return [];
        return [
          {
            "~types": undefined as never,
            dependencies: [],
            run: (args) => {
              const runtime = permissionRuntime();
              return (runtime?.middleware ?? requirePermission)(needed).run(args);
            },
          },
        ];
      },
    },
  ],
  services: {
    permissionError: ({ router, match, component }: any) => {
      if (!isMissingPermission(match.error)) return undefined;
      return createElement(permissionRuntime()?.gate ?? (PermissionGate as never), {
        key: match.error.permission,
        router,
        routeId: match.routeId,
        error: match.error,
        component: component ?? DefaultPermission,
      } as never);
    },
  },
});
