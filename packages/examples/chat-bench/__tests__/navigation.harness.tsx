import "./app";
import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { renderRouter, simulateDeepLink } from "@flyck/testing";
import { drawerSnapshots } from "flyck/internal";
import { Platform } from "nitro-ui-core";
import { routeTree } from "../src/routeTree.gen";
import { CONTACT } from "../src/app/_tabs/chats/modules/helpers/conversation";
import { chatStore, resetChats, unreadChats, updateChat } from "../src/lib/store";

// The app's navigation: five tabs, the chat list's filters, the conversation stack, the new-chat
// and settings modals, sheets, the full-screen story and deep links.

async function open(initialUrl: string) {
  resetChats();
  const app = await renderRouter({ routeTree, initialUrl, linking: { prefixes: ["chatbench://"] } });
  await app.settle();
  return app;
}

const path = (app: Awaited<ReturnType<typeof open>>) => app.router.state.location.pathname;

/** The Lists drawer of the focused chats screen. */
const lists = () => drawerSnapshots().find((drawer) => drawer.layoutId === "/_tabs/chats/_lists" && drawer.focused);

describe("navigation", () => {
  it("opens on the Chats tab", async () => {
    const app = await open("/");
    expect(path(app)).toBe("/chats");
  });

  it("switches between the five tabs", async () => {
    const app = await open("/chats");
    for (const tab of ["/updates", "/calls", "/communities", "/you", "/chats"] as const) {
      await app.router.navigate({ to: tab });
      await app.settle();
      expect(path(app)).toBe(tab);
    }
    app.expectInSync();
  });

  it("filters the chat list through its search param", async () => {
    const app = await open("/chats?filter=unread");
    expect(app.router.state.location.search).toEqual({ filter: "unread" });
    await app.router.navigate({ to: "/chats", search: { filter: "groups" } });
    await app.settle();
    expect(app.router.state.location.search).toEqual({ filter: "groups" });
  });

  it("archives a chat and lists it under Archived", async () => {
    const app = await open("/chats");
    updateChat("rafa", { archived: true });
    await app.router.navigate({ to: "/chats/archived" });
    await app.settle();
    expect(path(app)).toBe("/chats/archived");
    expect(chatStore.get().find((chat) => chat.id === "rafa")?.archived).toBe(true);
  });

  it("counts unread chats for the tab badge", async () => {
    await open("/chats");
    const before = unreadChats(chatStore.get());
    updateChat("maya", { unread: 0 });
    expect(unreadChats(chatStore.get())).toBe(before - 1);
  });

  it("opens the new-chat modal and starts a chat from it", async () => {
    const app = await open("/chats");
    await app.router.navigate({ to: "/new-chat" });
    await app.settle();
    expect(path(app)).toBe("/new-chat");
    app.router.history.replace("/chats/ilya");
    await app.settle();
    expect(path(app)).toBe("/chats/ilya");
  });

  it("opens the attach sheet over the conversation", async () => {
    const app = await open(`/chats/${CONTACT.id}`);
    await app.router.navigate({ to: "/attach/$chatId", params: { chatId: CONTACT.id } });
    await app.settle();
    expect(path(app)).toBe(`/attach/${CONTACT.id}`);
    app.router.history.back();
    await app.settle();
    expect(path(app)).toBe(`/chats/${CONTACT.id}`);
  });

  it("pushes a settings page inside the settings modal", async () => {
    const app = await open("/you");
    await app.router.navigate({ to: "/settings" });
    await app.settle();
    expect(path(app)).toBe("/settings");
    await app.router.navigate({ to: "/settings/$page", params: { page: "privacy" } });
    await app.settle();
    expect(path(app)).toBe("/settings/privacy");
    app.expectInSync();
    app.router.history.back();
    await app.settle();
    expect(path(app)).toBe("/settings");
  });

  it("pushes the profile editor from You", async () => {
    const app = await open("/you");
    await app.router.navigate({ to: "/you/profile" });
    await app.settle();
    await app.router.navigate({ to: "/you/edit/$field", params: { field: "about" } });
    await app.settle();
    expect(path(app)).toBe("/you/edit/about");
  });

  it("opens call info and a story", async () => {
    const app = await open("/calls");
    await app.router.navigate({ to: "/calls/$callId", params: { callId: "call-2" } });
    await app.settle();
    expect(path(app)).toBe("/calls/call-2");
    await app.router.navigate({ to: "/story/$id", params: { id: "kai" } });
    await app.settle();
    expect(path(app)).toBe("/story/kai");
  });

  it("opens a conversation from a deep link", async () => {
    const app = await open("/calls");
    expect(await simulateDeepLink(app, `chatbench://chats/${CONTACT.id}`)).toBe(true);
    await waitFor(() => expect(path(app)).toBe(`/chats/${CONTACT.id}`));
  });

  it("lists the chat folders in a drawer, selected by the location", async () => {
    const app = await open("/chats");
    await waitFor(() => expect(lists()?.selectedId).toBe("all"));
    expect(lists()!.itemIds).toEqual(["all", "unread", "favorites", "groups", "family", "work", "archived"]);
    lists()!.select("unread");
    await app.settle();
    expect(app.router.state.location.search).toEqual({ filter: "unread" });
    await waitFor(() => expect(lists()?.selectedId).toBe("unread"));
    lists()!.select("work");
    await app.settle();
    expect(app.router.state.location.search).toEqual({ list: "work" });
    lists()!.select("archived");
    await app.settle();
    expect(path(app)).toBe("/chats/archived");
    await waitFor(() => expect(lists()?.selectedId).toBe("archived"));
    app.expectInSync();
  });

  it("opens and closes the drawer through the native view", async () => {
    await open("/chats");
    await waitFor(() => expect(lists()).toBeDefined());
    expect(lists()!.isOpen).toBe(false);
    lists()!.controls.open();
    await waitFor(() => expect(lists()!.isOpen).toBe(true));
    lists()!.controls.close();
    await waitFor(() => expect(lists()!.isOpen).toBe(false));
  });

  it("opens the drawer as a full-height panel over the bars and tabs, from the leading edge", async () => {
    await open("/chats");
    await waitFor(() => expect(lists()).toBeDefined());
    lists()!.controls.open();
    await waitFor(() => expect(lists()!.isOpen).toBe(true));
    // The panel settles once its slide-in ends.
    await waitFor(() => {
      const [x, y, width, height, windowWidth, windowHeight] = lists()!.panelFrame;
      expect(width).toBeGreaterThan(0);
      expect(Math.abs(y!)).toBeLessThan(1);
      expect(Math.abs(height! - windowHeight!)).toBeLessThan(1);
      // The leading edge: the left, or the right in a right-to-left language.
      const leading = Math.abs(x!) < 1 || Math.abs(x! + width! - windowWidth!) < 1;
      expect(leading).toBe(true);
    });
    lists()!.controls.close();
    await waitFor(() => expect(lists()!.isOpen).toBe(false));
    expect(lists()!.panelFrame).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it("puts the drawer's navigation icon in the Android top app bar", async () => {
    await open("/chats");
    await waitFor(() => expect(lists()).toBeDefined());
    // iOS opens the drawer from the "…" menu and an edge swipe; the toggle is Android's.
    await waitFor(() => expect(lists()!.navigationIconShown).toBe(Platform.OS === "android"));
  });

  it("keeps the conversation outside the drawer", async () => {
    const app = await open(`/chats/${CONTACT.id}`);
    expect(path(app)).toBe(`/chats/${CONTACT.id}`);
    expect(lists()).toBeUndefined();
  });
});
