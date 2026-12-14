import type {} from "@flyck/activity";
import type {} from "@flyck/auth";
import type {} from "@flyck/auth/register";
import type {} from "@flyck/camera";
import type {} from "@flyck/db";
import type {} from "@flyck/db/register";
import type {} from "@flyck/device/audio";
import type {} from "@flyck/device/audio/ui";
import type {} from "@flyck/device/clipboard";
import type {} from "@flyck/device/file-system";
import type {} from "@flyck/device/haptics";
import type {} from "@flyck/device/image-picker";
import type {} from "@flyck/device/location";
import type {} from "@flyck/device/review";
import type {} from "@flyck/device/plugin";
import type {} from "@flyck/devtools";
import type {} from "@flyck/env";
import type {} from "@flyck/flags";
import type {} from "@flyck/flags/register";
import type {} from "@flyck/forms";
import type {} from "@flyck/i18n";
import type {} from "@flyck/i18n/register";
import type {} from "@flyck/image";
import type {} from "@flyck/lottie";
import type {} from "@flyck/notifications";
import type {} from "@flyck/notifications/register";
import type {} from "@flyck/permissions";
import type {} from "@flyck/permissions/register";
import type {} from "@flyck/purchases";
import type {} from "@flyck/share";
import type {} from "@flyck/splash";
import type {} from "@flyck/spotlight";
import type {} from "@flyck/spotlight/register";
import type {} from "@flyck/style";
import type {} from "@flyck/tasks";
import type {} from "@flyck/telemetry";
import type {} from "@flyck/telemetry/register";
import type {} from "@flyck/testing";
import type {} from "@flyck/ui";
import type {} from "@flyck/ui/ios";
import type {} from "@flyck/ui/android";
import type {} from "@flyck/video";
import { expectTypeOf, test } from "vite-plus/test";
import { createRootRoute, createRoute } from "flyck";
import type { RootRouteOptionsExtensions } from "@tanstack/router-core";

test("all installed packages contribute route and root options together", () => {
  const root = createRootRoute({});
  const route = createRoute({
    getParentRoute: () => root,
    path: "/all-packages",
    biometric: true,
    permissions: ["camera"],
    notification: { foreground: () => "none" },
    telemetry: { name: "all-packages", track: false },
    index: false,
  });
  expectTypeOf(route.options.biometric).not.toBeAny();
  expectTypeOf(route.options.permissions).not.toBeAny();
  expectTypeOf<RootRouteOptionsExtensions["auth"]>().not.toBeAny();
  expectTypeOf<RootRouteOptionsExtensions["flags"]>().not.toBeAny();
  expectTypeOf(root.options.sync).not.toBeAny();
});
