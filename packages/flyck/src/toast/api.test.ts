import { describe, expect, it, vi } from "vite-plus/test";
import { createRouter } from "../router/createRouter";
import { createRootRoute } from "../router/route";
import { toast, toastQueue } from "./api";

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
