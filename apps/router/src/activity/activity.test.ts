import { describe, expect, it, vi } from "vite-plus/test";

// Unit tests run without Nitro's native runtime.
vi.mock("./native", () => ({ nativeActivity: () => undefined }));
import { createRouter, type AnyNitroRouter } from "../router/createRouter";
import { createRootRoute, createRoute } from "../router/route";
import { attachSlots } from "../slots/slotRouter";
import { firstLoadSettled } from "../splash/firstLoad";
import { setSourceToken } from "../linking/linking";
import { widgetUrl } from "./widgets";

setSourceToken("t0ken");

function app() {
  const root = createRootRoute({} as never);
  const home = createRoute({ getParentRoute: () => root, path: "/" } as never);
  const note = createRoute({ getParentRoute: () => root, path: "notes/$id" } as never);
  return createRouter({
    routeTree: root.addChildren([home, note]),
    linking: { prefixes: ["myapp://", "https://example.com"] },
  } as never) as unknown as AnyNitroRouter;
}

describe("widgetUrl", () => {
  it("builds a URL under the first linking prefix that opens its target as a widget tap", async () => {
    const router = app();
    await firstLoadSettled(router);
    const url = widgetUrl({ to: "/notes/$id", params: { id: "42" }, search: { tab: 1 } } as never);
    expect(url).toBe("myapp://notes/42?tab=1&nitro-router-source=widget.t0ken");
    await router.openUrl(url);
    expect(router.state.location.href).toBe("/notes/42?tab=1");
    expect(router.state.location.state.source).toBe("widget");
  });

  it("builds with the app's router, not a slot router created after it", async () => {
    const router = app();
    const stub = createRootRoute();
    const queue = createRoute({ getParentRoute: () => stub, path: "queue" } as never);
    attachSlots(router, [["__root__", "player", stub.addChildren([queue]), () => null]]);
    await firstLoadSettled(router);
    expect(widgetUrl({ to: "/notes/$id", params: { id: "1" } } as never)).toBe(
      "myapp://notes/1?nitro-router-source=widget.t0ken",
    );
  });
});
