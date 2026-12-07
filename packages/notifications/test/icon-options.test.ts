import { expect, test } from "vite-plus/test";
import { parseNotifications } from "../src/plugin/notifications";
test("the notifications package validates its small icon option", () => {
  expect(parseNotifications({ icon: "./assets/bell.png" }).icon).toBe("./assets/bell.png");
  expect(() => parseNotifications({ icon: 3 })).toThrow(/icon must be a path to a \.png/);
});
test("the shared task and notification icon lookups stay identical", async () => {
  const { readFileSync } = await import("node:fs");
  const own = readFileSync(
    new URL("../android/src/main/java/com/margelo/nitro/flyck_notifications/NotificationSmallIcon.kt", import.meta.url)
      .pathname,
    "utf8",
  );
  const core = readFileSync(
    new URL("../../flyck/android/src/main/java/com/margelo/nitro/flyck/NotificationIcons.kt", import.meta.url).pathname,
    "utf8",
  );
  const body = (source: string) => source.slice(source.indexOf("fun notificationSmallIcon"));
  expect(body(own)).toBe(body(core));
});
