import "../../test/register";
import { describe, expect, it } from "vite-plus/test";
import { createRouter, type AnyFlyck } from "../router/createRouter";
import { createRootRoute, createRoute } from "../router/route";
import { createScreenViewReader } from "./screenView";

function setup() {
  const root = createRootRoute();
  const home = createRoute({ getParentRoute: () => root, path: "/", component: () => "home" });
  const a = createRoute({ getParentRoute: () => root, path: "a", component: () => "a" });
  const b = createRoute({ getParentRoute: () => root, path: "b", component: () => "b" });
  return createRouter({ routeTree: root.addChildren([home, a, b]), initialHref: "/" } as never) as AnyFlyck;
}

const keys = (router: AnyFlyck) => router.outlets.snapshot().outlets.main!.map((entry) => entry.nativeKey);

describe("a screen's view of the outlet tree", () => {
  it("keeps its identity across navigations that leave the screen alone", async () => {
    const router = setup();
    await router.load();
    const read = createScreenViewReader(router.outlets, keys(router)[0]);
    const before = read();
    expect(before.matches?.at(-1)?.routeId).toBe("/");

    await router.navigate({ to: "/a" } as never);
    await router.navigate({ to: "/b" } as never);
    expect(keys(router)).toHaveLength(3);
    expect(read()).toBe(before);
  });

  it("changes when the screen's own entry commits", async () => {
    const router = setup();
    await router.load();
    await router.navigate({ to: "/a" } as never);
    const read = createScreenViewReader(router.outlets, keys(router)[1]);
    const shown = read();
    expect(shown.status).toBe("committed");
    expect(shown.matches?.at(-1)?.routeId).toBe("/a");

    await router.navigate({ to: "/b", replace: true } as never);
    const replaced = read();
    expect(replaced).not.toBe(shown);
  });
});
