import "./register";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { NativeNotificationRequest } from "./specs/Notifications.nitro";

const native = {
  scheduled: [] as NativeNotificationRequest[],
  cleared: [] as string[],
  schedule: async (request: NativeNotificationRequest) => {
    native.scheduled.push(request);
  },
  clearConversation: (id: string) => native.cleared.push(id),
};

vi.mock("./native", () => ({ nativeNotifications: () => native }));
import { createRouter, createRootRoute, createRoute } from "flyck";
import { clearConversation, schedule } from "./index";
import { conversationText, nativeConversation, notificationImage } from "./conversation";

function app() {
  const root = createRootRoute({} as never);
  const chat = createRoute({ getParentRoute: () => root, path: "chats/$chatId" } as never);
  return createRouter({ routeTree: root.addChildren([chat]) } as never);
}

/** A bundled image, as `import avatar from "./maya.png"` gives one. */
function bundled(width: number, height: number) {
  const image = {
    width,
    height,
    resizeAsync: vi.fn(async (w: number, h: number) => ({ ...image, width: w, height: h })),
    toBase64Async: vi.fn(async () => "iVBORw0KGgo="),
  };
  return { loader: { loadImage: vi.fn(async () => image) }, image };
}

const maya = { id: "maya", name: "Maya Torres", avatar: "https://example.com/maya.png" };

beforeEach(() => {
  native.scheduled = [];
  native.cleared = [];
});

describe("schedule with a conversation", () => {
  it("maps the messages, people and the URL, and names the notification after the conversation", async () => {
    app();
    const id = await schedule({
      to: "/chats/$chatId",
      params: { chatId: "maya" },
      channel: "messages",
      conversation: {
        id: "maya",
        messages: [
          { text: "Are you around?", at: 1000, sender: maya },
          { text: "Yes", at: new Date(2000), sender: "me" },
          { text: "Coffee?", at: 3000, sender: maya },
        ],
        me: { name: "Sam" },
      },
      actions: [{ id: "reply", title: "Reply", textInput: true }],
    } as never);
    expect(id).toBe("conversation:maya");
    expect(native.scheduled).toEqual([
      {
        id: "conversation:maya",
        title: "Maya Torres",
        body: "Coffee?",
        url: "/chats/maya",
        channel: "messages",
        actions: [{ id: "reply", title: "Reply", textInput: true }],
        conversation: {
          id: "maya",
          isGroup: false,
          me: { id: "me", name: "Sam" },
          messages: [
            { text: "Are you around?", at: 1000, sender: maya },
            { text: "Yes", at: 2000 },
            { text: "Coffee?", at: 3000, sender: maya },
          ],
        },
      },
    ]);
  });

  it("titles a group with its name and prefixes the fallback body with the sender", async () => {
    app();
    await schedule({
      id: "custom",
      conversation: {
        id: "trip",
        title: "Weekend trip",
        isGroup: true,
        messages: [{ text: "Tickets booked", sender: { id: "noor", name: "Noor" } }],
      },
    } as never);
    const [request] = native.scheduled;
    expect(request).toMatchObject({ id: "custom", title: "Weekend trip", body: "Noor: Tickets booked" });
    expect(request!.conversation!.messages[0]!.at).toBeTypeOf("number");
  });

  it("keeps a given title and body as the fallback text", async () => {
    app();
    await schedule({
      title: "New message",
      body: "Open Flyck Chat",
      conversation: { id: "maya", messages: [{ text: "Hi", sender: maya }] },
    } as never);
    expect(native.scheduled[0]).toMatchObject({ title: "New message", body: "Open Flyck Chat" });
  });

  it("leaves plain notifications as they were", async () => {
    app();
    await schedule({ id: "plain", title: "Reminder" } as never);
    expect(native.scheduled).toEqual([{ id: "plain", title: "Reminder", actions: [] }]);
  });

  it("clearConversation reaches the native side", () => {
    clearConversation("maya");
    expect(native.cleared).toEqual(["maya"]);
  });
});

describe("nativeConversation", () => {
  it("reads a bundled avatar once per sender as a PNG data URL, at most 192 pixels wide", async () => {
    const { loader, image } = bundled(512, 256);
    const sender = { id: "maya", name: "Maya", avatar: loader as never };
    const conversation = await nativeConversation(
      {
        id: "maya",
        messages: [
          { text: "One", sender },
          { text: "Two", sender },
        ],
      },
      5,
    );
    expect(loader.loadImage).toHaveBeenCalledTimes(1);
    expect(image.resizeAsync).toHaveBeenCalledWith(192, 96);
    expect(conversation.messages).toEqual([
      { text: "One", at: 5, sender: { id: "maya", name: "Maya", avatar: "data:image/png;base64,iVBORw0KGgo=" } },
      { text: "Two", at: 5, sender: { id: "maya", name: "Maya", avatar: "data:image/png;base64,iVBORw0KGgo=" } },
    ]);
  });

  it("shows the notification without a picture it cannot read", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const loader = { loadImage: vi.fn(async () => Promise.reject(new Error("missing"))) };
    const conversation = await nativeConversation({
      id: "maya",
      messages: [{ text: "Hi", sender: { id: "maya", name: "Maya", avatar: loader as never } }],
    });
    warn.mockRestore();
    expect(conversation.messages[0]!.sender).toEqual({ id: "maya", name: "Maya" });
  });

  it.each([
    [{ id: "", messages: [{ text: "x", sender: "me" }] }, /conversation\.id/],
    [{ id: "a", messages: [] }, /at least one message/],
    [{ id: "a", isGroup: true, messages: [{ text: "x", sender: "me" }] }, /group conversation needs a title/],
    [{ id: "a", title: " ", messages: [{ text: "x", sender: "me" }] }, /title must not be empty/],
    [{ id: "a", messages: [{ text: "", sender: "me" }] }, /messages\[0\]\.text/],
    [{ id: "a", messages: [{ text: "x", sender: { id: "", name: "N" } }] }, /sender\.id/],
    [{ id: "a", messages: [{ text: "x", sender: { id: "n", name: "" } }] }, /sender\.name/],
    [{ id: "a", messages: [{ text: "x", at: Number.NaN, sender: "me" }] }, /at must be a valid date/],
    [{ id: "a", messages: [{ text: "x", sender: { id: "n", name: "N", avatar: "" } }] }, /avatar must not be empty/],
  ])("rejects %j", async (conversation, message) => {
    await expect(nativeConversation(conversation as never)).rejects.toThrow(message);
  });

  it("schedule rejects an invalid conversation without posting", async () => {
    app();
    await expect(schedule({ conversation: { id: "a", messages: [] } } as never)).rejects.toThrow(/message/);
    expect(native.scheduled).toEqual([]);
  });
});

describe("conversationText", () => {
  it("titles a direct chat after the other person even when the user wrote last", () => {
    expect(
      conversationText({
        id: "maya",
        isGroup: false,
        messages: [
          { text: "Hi", at: 1, sender: { id: "maya", name: "Maya" } },
          { text: "Hey", at: 2 },
        ],
      }),
    ).toEqual({ title: "Maya", body: "Hey" });
  });
});

describe("notificationImage", () => {
  it("turns a bundled image into a small data URL a notification view can draw", async () => {
    const { loader, image } = bundled(800, 400);
    expect(await notificationImage(loader as never)).toBe("data:image/png;base64,iVBORw0KGgo=");
    expect(image.resizeAsync).toHaveBeenCalledWith(192, 96);
  });

  it("keeps a URL, and leaves out a picture it can't read", async () => {
    expect(await notificationImage("https://example.com/a.png")).toBe("https://example.com/a.png");
    expect(await notificationImage(undefined)).toBeUndefined();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const broken = { loadImage: vi.fn(async () => Promise.reject(new Error("missing"))) };
    expect(await notificationImage(broken as never)).toBeUndefined();
    warn.mockRestore();
  });
});
