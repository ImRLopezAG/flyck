import "./register";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { NativeNotificationRequest, PushToken } from "./specs/Notifications.nitro";

const native = {
  available: true,
  scheduled: [] as NativeNotificationRequest[],
  cancelled: [] as string[],
  listeners: [] as ((token: PushToken) => void)[],
  requestPermission: async () => "provisional" as const,
  getPushToken: async (): Promise<PushToken> => ({ type: "apns", token: "abc" }),
  addTokenListener(listener: (token: PushToken) => void) {
    native.listeners.push(listener);
    return { remove: () => native.listeners.splice(native.listeners.indexOf(listener), 1) };
  },
  schedule: async (request: NativeNotificationRequest) => {
    native.scheduled.push(request);
  },
  cancel: (id: string) => native.cancelled.push(id),
  setBadge: async () => undefined,
};

// Unit tests run without Nitro's native runtime.
vi.mock("./native", () => ({ nativeNotifications: () => (native.available ? native : undefined) }));
import { createRouter } from "flyck";
import { createRootRoute, createRoute } from "flyck";
import { getPushToken, onTokenChange, schedule } from "./index";

function app() {
  const root = createRootRoute({} as never);
  const home = createRoute({ getParentRoute: () => root, path: "/" } as never);
  const note = createRoute({ getParentRoute: () => root, path: "notes/$id" } as never);
  return createRouter({ routeTree: root.addChildren([home, note]) } as never);
}

beforeEach(() => {
  native.available = true;
  native.scheduled = [];
  native.cancelled = [];
  native.listeners = [];
});

describe("schedule", () => {
  it("stores the target's href as the payload URL and passes the seconds trigger", async () => {
    app();
    const id = await schedule({
      id: "note-42",
      title: "Note",
      body: "Open it",
      to: "/notes/$id",
      params: { id: "42" },
      search: { tab: 1 },
      trigger: { seconds: 5 },
      channel: "messages",
      badge: 3,
    } as never);
    expect(id).toBe("note-42");
    expect(native.scheduled).toEqual([
      {
        id: "note-42",
        title: "Note",
        body: "Open it",
        url: "/notes/42?tab=1",
        seconds: 5,
        channel: "messages",
        badge: 3,
        actions: [],
      },
    ]);
  });

  it("maps at and daily triggers and actions, and generates an id when none is given", async () => {
    app();
    const at = new Date("2026-12-24T09:00:00Z");
    const first = await schedule({ title: "At", trigger: { at } } as never);
    const second = await schedule({
      title: "Daily",
      trigger: { repeat: "daily", hour: 8, minute: 30 },
      actions: [
        { id: "reply", title: "Reply", textInput: { placeholder: "Message", buttonTitle: "Send" } },
        { id: "read", title: "Mark read" },
      ],
    } as never);
    expect(first).not.toBe(second);
    expect(native.scheduled[0]).toEqual({ id: first, title: "At", at: at.getTime(), actions: [] });
    expect(native.scheduled[1]).toEqual({
      id: second,
      title: "Daily",
      dailyHour: 8,
      dailyMinute: 30,
      actions: [
        { id: "reply", title: "Reply", textInput: true, placeholder: "Message", buttonTitle: "Send" },
        { id: "read", title: "Mark read", textInput: false },
      ],
    });
  });

  it("rejects triggers the platforms cannot schedule", async () => {
    app();
    await expect(schedule({ title: "x", trigger: { seconds: 0 } } as never)).rejects.toThrow(/seconds/);
    await expect(schedule({ title: "x", trigger: { repeat: "daily", hour: 24 } } as never)).rejects.toThrow(/hour/);
    expect(native.scheduled).toEqual([]);
  });

  it("fails without the native module", async () => {
    native.available = false;
    await expect(schedule({ title: "x" } as never)).rejects.toThrow(/native module/);
  });
});

describe("permission, tokens, cancel", () => {
  it("reports token rotations until unsubscribed", () => {
    const seen: PushToken[] = [];
    const stop = onTokenChange((token) => seen.push(token));
    native.listeners[0]!({ type: "fcm", token: "new" });
    stop();
    expect(seen).toEqual([{ type: "fcm", token: "new" }]);
    expect(native.listeners).toEqual([]);
  });

  it("replays the current token to a new listener, once and not over a newer rotation", async () => {
    const seen: string[] = [];
    const stop = onTokenChange((token) => seen.push(token.token));
    await Promise.resolve();
    await Promise.resolve();
    expect(seen).toEqual(["abc"]);
    native.listeners[0]!({ type: "apns", token: "rotated" });
    expect(seen).toEqual(["abc", "rotated"]);
    stop();
    const late: string[] = [];
    const stopLate = onTokenChange((token) => late.push(token.token));
    native.listeners[0]!({ type: "apns", token: "newest" });
    await Promise.resolve();
    await Promise.resolve();
    expect(late).toEqual(["newest"]);
    stopLate();
  });

  it("reports push as unavailable without the native module", async () => {
    native.available = false;
    await expect(getPushToken()).rejects.toThrow(/native module/);
    expect(onTokenChange(() => undefined)).toBeTypeOf("function");
  });
});
