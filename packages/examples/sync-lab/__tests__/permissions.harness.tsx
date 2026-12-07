import "@flyck/devtools/register";
// permissions — begin
// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { Text } from "nitro-ui-renderer";
import { createRootRoute, createRoute } from "flyck";
import {
  permissions,
  type PermissionComponentProps,
  type PermissionName,
  type PermissionStatus,
} from "@flyck/permissions";
import { renderRouter } from "@flyck/testing";

// The native module without driving the system prompts: every permission reports a valid status
// without prompting, and a route with `permissions` shows its permissionComponent while the camera
// is not granted. The prompts, blocked permissions, limited photo access and Settings run on the
// simulator and emulator with the device tools.

const STATUSES: PermissionStatus[] = ["granted", "denied", "blocked", "limited", "undetermined"];
const NAMES: PermissionName[] = [
  "camera",
  "microphone",
  "photos",
  "contacts",
  "location",
  "locationAlways",
  "notifications",
];

function routeTree() {
  const root = createRootRoute();
  const home = createRoute({ getParentRoute: () => root, path: "/", component: () => <Text>home</Text> });
  const scan = createRoute({
    getParentRoute: () => root,
    path: "scan",
    permissions: ["camera"],
    permissionComponent: ({ permission, status }: PermissionComponentProps) => (
      <Text>{`explain ${permission} ${status}`}</Text>
    ),
    component: () => <Text>scanner</Text>,
  } as never);
  return root.addChildren([home, scan]);
}

describe("permissions", () => {
  it("reports a status for every permission without prompting", async () => {
    for (const name of NAMES) {
      expect(STATUSES).toContain(await permissions.check(name));
    }
  });

  it("a route's permissions gate it until they are granted", async () => {
    const app = await renderRouter({ routeTree: routeTree(), initialUrl: "/" });
    const camera = await permissions.check("camera");
    await app.router.navigate({ to: "/scan" } as never);
    const allowed = camera === "granted" || camera === "limited";
    await waitFor(() => {
      const match = app.router.state.matches.at(-1);
      expect(allowed ? match?.status === "success" : match?.status === "error").toBe(true);
    });
    app.expectInSync();
  });
});
// permissions — end
