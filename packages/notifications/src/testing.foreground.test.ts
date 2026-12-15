import "./register";
import type { RenderedRouter } from "@flyck/testing";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createRootRoute, createRoute, createRouter } from "flyck";
import { toastQueue } from "flyck/kit";
import { simulateForegroundNotification } from "./testing";

vi.mock("@flyck/testing", () => ({ renderRouter: vi.fn() }));

afterEach(() => {
  vi.restoreAllMocks();
  for (const shown of toastQueue.visible()) toastQueue.dismiss(shown.id);
});

/** `__root` with `/chats/$id` and `/notes/$id`, starting on chat 1. */
function app(options: { rootNotification?: object; chatNotification?: object } = {}) {
  const root = createRootRoute({ notification: options.rootNotification } as never);
  const chat = createRoute({
    getParentRoute: () => root,
    path: "chats/$id",
    notification: options.chatNotification,
  } as never);
  const note = createRoute({ getParentRoute: () => root, path: "notes/$id" } as never);
  const router = createRouter({
    routeTree: root.addChildren([chat, note]),
    initialHref: "/chats/1",
    linking: { prefixes: ["myapp://"] },
  } as never);
  return { router } as RenderedRouter;
}

describe("simulateForegroundNotification", () => {
  it("lets the focused route decide, hiding its own chat and showing a banner for another", async () => {
    const seen: unknown[] = [];
    const rendered = app({
      chatNotification: {
        foreground: ({ data, params }: { data: { chatId?: string }; params: { id: string } }) => {
          seen.push({ data, params });
          return data.chatId === params.id ? "none" : "banner";
        },
      },
    });
    await rendered.router.launched;
    await rendered.router.navigate({ to: "/chats/1" } as never);
    expect((await simulateForegroundNotification(rendered, { data: { chatId: "1" } })).presentation).toBe("none");
    expect((await simulateForegroundNotification(rendered, { data: { chatId: "2" } })).presentation).toBe("banner");
    expect(seen).toEqual([
      { data: { chatId: "1" }, params: { id: "1" } },
      { data: { chatId: "2" }, params: { id: "1" } },
    ]);
    expect(toastQueue.visible()).toEqual([]);
  });

  it("falls back to __root's choice, then to a banner when none is set or it throws", async () => {
    const quiet = app({ rootNotification: { foreground: () => "none" } });
    await quiet.router.launched;
    expect((await simulateForegroundNotification(quiet)).presentation).toBe("none");

    const plain = app();
    await plain.router.launched;
    expect((await simulateForegroundNotification(plain)).presentation).toBe("banner");

    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const broken = app({
      rootNotification: {
        foreground: () => {
          throw new Error("broken");
        },
      },
    });
    await broken.router.launched;
    expect((await simulateForegroundNotification(broken)).presentation).toBe("banner");
    expect(error).toHaveBeenCalledOnce();
  });

  it("shows a toast whose tap opens the URL as a notification, and removes it on dismiss", async () => {
    const rendered = app({ rootNotification: { foreground: () => "toast" } });
    await rendered.router.launched;
    const delivery = await simulateForegroundNotification(rendered, {
      title: "Ana",
      body: "On my way",
      url: "myapp://notes/9",
    });
    expect(delivery.presentation).toBe("toast");
    expect(toastQueue.visible().map((shown) => shown.toast)).toMatchObject([
      { title: "Ana", description: "On my way" },
    ]);
    await expect(delivery.tapToast()).resolves.toBe(true);
    expect(rendered.router.state.location.pathname).toBe("/notes/9");
    expect(rendered.router.state.location.state.source).toBe("notification");
    delivery.dismiss();
    delivery.dismiss();
    expect(toastQueue.visible()).toEqual([]);
  });

  it("a toast without a URL opens nothing when tapped", async () => {
    const rendered = app({ rootNotification: { foreground: () => "toast" } });
    await rendered.router.launched;
    const delivery = await simulateForegroundNotification(rendered, { title: "Ana" });
    await expect(delivery.tapToast()).resolves.toBe(false);
    expect(rendered.router.state.location.pathname).toBe("/chats/1");
    delivery.dismiss();
    expect(toastQueue.visible()).toEqual([]);
  });

  it("a banner or hidden arrival has no toast to tap or dismiss", async () => {
    const rendered = app();
    await rendered.router.launched;
    const delivery = await simulateForegroundNotification(rendered, { url: "myapp://notes/9" });
    await expect(delivery.tapToast()).resolves.toBe(false);
    expect(() => delivery.dismiss()).not.toThrow();
    expect(rendered.router.state.location.pathname).toBe("/chats/1");
  });
});
