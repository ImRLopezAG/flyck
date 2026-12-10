import { describe, expect, it, vi } from "vite-plus/test";
import { createRouter } from "../router/createRouter";
import { createRootRoute } from "../router/route";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { RouterContext } from "../router/context";
import { toast, toastQueue, useToast, type ToastApi } from "./api";

describe("toast.variant", () => {
  it("evaluates __root's toast option once per call", () => {
    const option = vi.fn(() => ({ variants: { saved: { title: "Saved" } } }));
    const router = createRouter({ routeTree: createRootRoute({ toast: option } as never), initialHref: "/" } as never);
    const id = toast.variant("saved" as never);
    expect(option).toHaveBeenCalledTimes(1);
    toastQueue.dismiss(id);
    router.disconnect();
  });
});

describe("toast routers", () => {
  const app = () => createRouter({ routeTree: createRootRoute(), initialHref: "/" } as never);

  it("toast tags its toast with the latest router, as in a single-window app", () => {
    const router = app();
    const id = toast({ title: "Hi", duration: "infinite" } as never);
    expect(toastQueue.visible().find((entry) => entry.id === id)?.router).toBe(router);
    toastQueue.dismiss(id);
    router.disconnect();
  });

  it("useToast tags its toast with the calling component's router, not the newest", () => {
    const a = app();
    const b = app();
    let api: ToastApi | undefined;
    const Probe = () => {
      api = useToast();
      return null;
    };
    renderToString(createElement(RouterContext.Provider, { value: a as never }, createElement(Probe)));
    const id = api!({ title: "From A", duration: "infinite" } as never);
    expect(toastQueue.visible().find((entry) => entry.id === id)?.router).toBe(a);
    toastQueue.dismiss(id);
    a.disconnect();
    b.disconnect();
  });
});
