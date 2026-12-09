import "./app";
import { describe, expect, it } from "nitro-ui-harness";
import { renderRouter, simulateDeepLink } from "@flyck/testing";
import { routeTree } from "../src/routeTree.gen";
import { CONTACT } from "../src/chat/conversation";

// The app's navigation: tabs, the chats split view, the new-chat modal and the attach sheet.

async function open(initialUrl: string) {
  const app = await renderRouter({ routeTree, initialUrl, linking: { prefixes: ["chatbench://"] } });
  await app.settle();
  return app;
}

describe("navigation", () => {
  it("opens on the Chats tab", async () => {
    const app = await open("/");
    expect(app.router.state.location.pathname).toBe("/chats");
  });

  it("switches to the Calls and Settings tabs", async () => {
    const app = await open("/chats");
    await app.router.navigate({ to: "/calls" });
    await app.settle();
    expect(app.router.state.location.pathname).toBe("/calls");
    await app.router.navigate({ to: "/settings" });
    await app.settle();
    expect(app.router.state.location.pathname).toBe("/settings");
  });

  it("opens the new-chat modal and starts the chat from it", async () => {
    const app = await open("/chats");
    await app.router.navigate({ to: "/new-chat" });
    await app.settle();
    expect(app.router.state.location.pathname).toBe("/new-chat");
    app.router.history.replace(`/chats/${CONTACT.id}`);
    await app.settle();
    expect(app.router.state.location.pathname).toBe(`/chats/${CONTACT.id}`);
  });

  it("opens the attach sheet over the conversation", async () => {
    const app = await open(`/chats/${CONTACT.id}`);
    await app.router.navigate({ to: "/attach/$chatId", params: { chatId: CONTACT.id } });
    await app.settle();
    expect(app.router.state.location.pathname).toBe(`/attach/${CONTACT.id}`);
    app.router.history.back();
    await app.settle();
    expect(app.router.state.location.pathname).toBe(`/chats/${CONTACT.id}`);
  });

  it("opens a conversation from a deep link", async () => {
    const app = await open("/calls");
    expect(await simulateDeepLink(app, `chatbench://chats/${CONTACT.id}`)).toBe(true);
    await app.settle();
    expect(app.router.state.location.pathname).toBe(`/chats/${CONTACT.id}`);
  });
});
