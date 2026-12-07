import { expect, it, vi } from "vite-plus/test";
import { defineExtension } from "flyck/kit";
import { renderRouter } from "@flyck/testing";
import { simulateNotificationTap } from "./testing";

vi.mock("@flyck/testing", () => ({ renderRouter: vi.fn(async () => ({ router: {} })) }));

it("sends simulated notification actions to the installed package service", async () => {
  const handle = vi.fn(async () => {});
  const stop = defineExtension({ name: "test-notification-actions", services: { notificationAction: handle } });
  const router = {};
  await simulateNotificationTap({ router } as never, "/messages/7", { action: "reply", text: "hello" });
  expect(handle).toHaveBeenCalledExactlyOnceWith(router, {
    notificationId: "simulated",
    actionId: "reply",
    text: "hello",
    url: "/messages/7",
    data: {},
  });
  stop();
});

it("hands a cold notification URL to the generic harness before router construction", async () => {
  const options = { routeTree: {} } as never;
  await simulateNotificationTap(options, "example://messages/7");
  expect(renderRouter).toHaveBeenCalledExactlyOnceWith({
    routeTree: {},
    incomingUrl: { url: "example://messages/7", source: "notification" },
  });
});
