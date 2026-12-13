import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vite-plus/test";
const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(path, "utf8");
it("report iOS limited Contacts access as limited through the availability-guarded status", () => {
  const source = read(join(root, "ios/HybridPermissions.swift"));
  const contacts = source.slice(
    source.indexOf("CNContactStore.authorizationStatus"),
    source.indexOf("case .location:", source.indexOf("CNContactStore.authorizationStatus")),
  );
  expect(contacts).not.toContain("rawValue == 3");
  expect(contacts).toMatch(/#available\(iOS 18\.0, \*\)[\s\S]*== \.limited/);
});

it("notification permission requests use shared native plumbing without importing notifications", () => {
  expect(read(join(root, "src/api.ts"))).not.toMatch(/from ["'][^"']*notifications/);
  const ios = read(join(root, "ios/HybridPermissions.swift"));
  expect(ios).toContain("try await PermissionRequests.notifications(");
  expect(ios).not.toContain("try? await PermissionRequests.notifications(");
  const android = read(join(root, "android/src/main/java/com/margelo/nitro/flyck_permissions/HybridPermissions.kt"));
  expect(android).toMatch(
    /PermissionName.NOTIFICATIONS[\s\S]*PermissionRequests.ask\(arrayOf\(Manifest.permission.POST_NOTIFICATIONS\)\)/,
  );
});

it("Bluetooth status and prompts are native on both platforms, without a silent power alert", () => {
  const ios = read(join(root, "ios/HybridPermissions.swift"));
  expect(ios).toContain("case .bluetooth: await BluetoothAuthorizer.shared.request()");
  expect(ios).toContain("CBCentralManagerOptionShowPowerAlertKey: false");
  // The prompt shows only from request(): check() reads the class property, which never prompts.
  const status = ios.slice(ios.indexOf("case .bluetooth:\n      switch CBManager.authorization"));
  expect(status).not.toMatch(/^[\s\S]{0,200}CBCentralManager\(/);
  const android = read(join(root, "android/src/main/java/com/margelo/nitro/flyck_permissions/HybridPermissions.kt"));
  expect(android).toContain("PermissionName.BLUETOOTH -> PermissionRequests.ask(bluetoothPermissions())");
  expect(android).toMatch(/BLUETOOTH_SCAN, Manifest\.permission\.BLUETOOTH_CONNECT/);
});
