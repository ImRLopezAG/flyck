import "../register";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { createRootRoute, createRoute, createRouter } from "flyck";
import type { NativeNotificationRequest } from "../specs/Notifications.nitro";
import { getNotification, notify, registerNotifications } from "../index";
import { setNotificationScheduler } from "../views";
import {
  createNotification,
  HStack,
  Image,
  renderNotificationView,
  Text,
  VStack,
  type StandardSchemaV1,
} from "./index";

function app() {
  const root = createRootRoute({} as never);
  const chat = createRoute({ getParentRoute: () => root, path: "chats/$chatId" } as never);
  return createRouter({ routeTree: root.addChildren([chat]) } as never);
}

const photoMessage = createNotification("photo-message")({
  validateData: (data: { chatId: string; from: string; photo: string; avatar?: string; caption?: string }) => data,
  content: ({ data }) => ({
    title: data.from,
    body: data.caption ?? "Photo",
    to: "/chats/$chatId" as never,
    params: { chatId: data.chatId } as never,
    channel: "messages",
    actions: [{ id: "reply", title: "Reply", textInput: true }],
  }),
  expanded: ({ data }) => (
    <VStack spacing={6}>
      <HStack spacing={8}>
        <Image src={data.avatar} size={28} round />
        <Text font="headline" color="theme.primary">
          {data.from}
        </Text>
      </HStack>
      <Image src={{ uri: data.photo }} height={140} />
      {data.caption ? <Text lineLimit={2}>{data.caption}</Text> : null}
    </VStack>
  ),
});

const plain = createNotification("new-message")({
  validateData: (data: { from: string; text: string }) => data,
  content: ({ data }) => ({ title: data.from, body: data.text }),
});

let sent: NativeNotificationRequest[] = [];
beforeEach(() => {
  sent = [];
  setNotificationScheduler(async (request) => {
    sent.push(request);
    return request.id;
  });
  registerNotifications({ "photo-message": photoMessage, "new-message": plain });
});
afterEach(() => setNotificationScheduler(undefined));

describe("createNotification", () => {
  it("renders the expanded view to the shared layout, with images and no undefined keys", () => {
    const view = renderNotificationView(photoMessage, { chatId: "c1", from: "Maya", photo: "https://x/p.jpg" });
    expect(view).toEqual({
      v: 1,
      id: "photo-message",
      expanded: {
        type: "vstack",
        spacing: 6,
        children: [
          {
            type: "hstack",
            spacing: 8,
            children: [{ type: "text", text: "Maya", font: "headline", color: "theme.primary" }],
          },
          { type: "image", src: "https://x/p.jpg", height: 140 },
        ],
      },
    });
  });

  it("an avatar becomes a round image of its size", () => {
    const view = photoMessage.render({ chatId: "c1", from: "Maya", photo: "p", avatar: "file:///a.png" });
    const header = (view!.expanded as { children: { children: unknown[] }[] }).children[0]!;
    expect(header.children[0]).toEqual({ type: "image", src: "file:///a.png", width: 28, height: 28, round: true });
  });

  it("writes the theme colours the view names in both schemes", () => {
    const theme = (primary: string) => ({
      colors: {
        primary,
        background: "#fff",
        card: "#eee",
        text: "#000",
        border: "#ccc",
        notification: "#f00",
        secondaryText: "#666",
      },
    });
    const view = photoMessage.render(
      { chatId: "c1", from: "Maya", photo: "p" },
      { light: theme("#4f46e5"), dark: theme("#818cf8") },
    );
    expect(view?.palette).toEqual({ "theme.primary": { light: "#4f46e5", dark: "#818cf8" } });
  });

  it("has no view without expanded or collapsed", () => {
    expect(plain.hasView).toBe(false);
    expect(plain.render({ from: "Maya", text: "Hi" })).toBeUndefined();
  });

  it("validates with a Standard Schema, and reports its issues", () => {
    const schema: StandardSchemaV1<{ n: string }, { n: number }> = {
      "~standard": {
        version: 1,
        vendor: "test",
        validate: (value) => {
          const n = Number((value as { n: string }).n);
          return Number.isNaN(n) ? { issues: [{ message: "n must be a number" }] } : { value: { n } };
        },
      },
    };
    const counted = createNotification("counted")({
      validateData: schema,
      content: ({ data }) => ({ title: `${data.n}` }),
    });
    expect(counted.validate({ n: "3" })).toEqual({ n: 3 });
    expect(() => counted.validate({ n: "x" })).toThrow('notification "counted" got invalid data: n must be a number');
  });

  it("a view can't hold a host element", () => {
    const broken = createNotification("broken")({
      validateData: (data: object) => data,
      content: () => ({ title: "x" }),
      expanded: () => <div />,
    });
    expect(() => broken.render({})).toThrow("<div> can't draw in a widget or a notification view");
  });
});

describe("notify", () => {
  it("sends the content, the route's href, the file's id and the rendered view", async () => {
    app();
    const id = await notify({
      from: "photo-message",
      data: { chatId: "c1", from: "Maya", photo: "https://x/p.jpg", caption: "Look" },
      id: "chat-c1",
      trigger: { seconds: 5 },
    });
    expect(id).toBe("chat-c1");
    const [request] = sent;
    expect(request).toMatchObject({
      id: "chat-c1",
      title: "Maya",
      body: "Look",
      url: "/chats/c1",
      seconds: 5,
      channel: "messages",
      kind: "photo-message",
      actions: [{ id: "reply", title: "Reply", textInput: true }],
    });
    expect(JSON.parse(request!.view!)).toMatchObject({ v: 1, id: "photo-message", expanded: { type: "vstack" } });
  });

  it("a notification without a view sends only the standard content", async () => {
    app();
    await getNotification("new-message").show({ from: "Maya", text: "Running late" });
    expect(sent[0]).toMatchObject({ title: "Maya", body: "Running late", kind: "new-message" });
    expect(sent[0]!.view).toBeUndefined();
    expect(sent[0]!.id).toMatch(/^flyck-/);
  });

  it("an unknown id throws, listing the app's notifications", async () => {
    await expect(notify({ from: "nope", data: {} } as never)).rejects.toThrow(
      'no notification "nope". The app\'s notifications are photo-message, new-message.',
    );
  });
});
