import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import {
  notificationTemplate,
  notificationsModule,
  readNotificationDeclarations,
  scanNotifications,
  syncNotificationTypes,
} from "./views";

let root: string;
const write = (path: string, text: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const conventions = { routesDirectory: "app", routeFileIgnorePattern: "(^|/)(modules|__tests__)(/|$)" };
const file = (id: string, extra = "") =>
  `export const Notification = createNotification("${id}")({\n  validateData: (d: object) => d,\n  content: () => ({ title: "x" }),${extra}\n});\n`;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-notification-files-"));
  write("src/app/index.tsx", "");
  write("src/app/chats/new-message.notification.tsx", file("new-message"));
  write("src/app/chats/photo-message.notification.tsx", file("photo-message", "\n  expanded: () => null,"));
  write("src/app/chats/modules/draft.notification.tsx", "");
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("notification files", () => {
  test("are collected under the routes folder by id, skipping ignored folders", () => {
    expect(scanNotifications(root, conventions).map((found) => found.id)).toEqual(["new-message", "photo-message"]);
  });

  test("declarations say which have an expanded view", () => {
    expect(readNotificationDeclarations(root, conventions).map(({ id, expanded }) => [id, expanded])).toEqual([
      ["new-message", false],
      ["photo-message", true],
    ]);
  });

  test("an id that doesn't match the file name fails", () => {
    write("src/app/chats/new-message.notification.tsx", file("old-message"));
    expect(() => readNotificationDeclarations(root, conventions)).toThrow(
      'src/app/chats/new-message.notification.tsx: createNotification("old-message") should be createNotification("new-message")',
    );
  });

  test("two files with one id fail, naming both", () => {
    write("src/app/orders/new-message.notification.tsx", file("new-message"));
    expect(() => scanNotifications(root, conventions)).toThrow('Two notifications have the id "new-message"');
  });

  test("notifications.gen.ts registers each file's type on Register", () => {
    syncNotificationTypes(root, conventions);
    const types = readFileSync(join(root, "src/notifications.gen.ts"), "utf8");
    expect(types).toContain(
      'import type { Notification as Notification0 } from "./app/chats/new-message.notification";',
    );
    expect(types).toContain('      "photo-message": typeof Notification1;');
    expect(types).toContain('declare module "flyck" {');
  });

  test("the registry module imports each file and registers it by id", () => {
    const code = notificationsModule(scanNotifications(root, conventions));
    expect(code).toContain(`import { registerNotifications } from "@flyck/notifications";`);
    expect(code).toContain(`registerNotifications({ "new-message": notification0, "photo-message": notification1 });`);
  });

  test("the template declares a notification with the file's id", () => {
    expect(notificationTemplate("order-shipped")).toContain(
      'export const Notification = createNotification("order-shipped")({',
    );
  });
});
