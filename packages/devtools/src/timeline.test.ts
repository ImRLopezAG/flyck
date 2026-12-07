import { describe, expect, it } from "vite-plus/test";
import { createMiddleware } from "flyck";
import { redirect } from "flyck";
import { createRouter, type AnyFlyck } from "flyck";
import { createRootRoute, createRoute } from "flyck";
import type { TimelineEvent } from "./protocol";
import { firstLoadSettled } from "flyck/kit";
import { recordTimeline } from "./timeline";

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** `/`, `/login`, and `/account` behind middleware that redirects to `/login` after 20 ms. */
function app() {
  const auth = createMiddleware().handler(async () => {
    await pause(20);
    throw redirect({ to: "/login" } as never);
  });
  const root = createRootRoute({} as never);
  const home = createRoute({ getParentRoute: () => root, path: "/" } as never);
  const login = createRoute({ getParentRoute: () => root, path: "login" } as never);
  const account = createRoute({ getParentRoute: () => root, path: "account", middleware: [auth] } as never);
  return createRouter({
    routeTree: root.addChildren([home, login, account]),
    linking: { prefixes: ["myapp://"] },
  } as never) as unknown as AnyFlyck;
}

describe("devtools timeline", () => {
  it("records a redirect with the middleware that sent it and how long it took", async () => {
    const router = app();
    await firstLoadSettled(router);
    const events: TimelineEvent[] = [];
    const stop = recordTimeline(router, (event) => events.push(event));
    await router.navigate({ to: "/account", state: { source: "notification" } } as never);
    await pause(10);
    stop();
    expect(events).toHaveLength(1);
    const [event] = events;
    expect(event).toMatchObject({ kind: "redirect", from: "/", to: "/login", source: "notification" });
    expect(event!.middleware).toHaveLength(1);
    expect(event!.middleware[0]!.outcome).toBe("redirect");
    expect(event!.middleware[0]!.durationMs).toBeGreaterThanOrEqual(15);
    expect(event!.durationMs).toBeGreaterThanOrEqual(event!.middleware[0]!.durationMs);
  });

  it("records the source of a URL handed to openUrl", async () => {
    const router = app();
    await firstLoadSettled(router);
    const events: TimelineEvent[] = [];
    const stop = recordTimeline(router, (event) => events.push(event));
    await router.openUrl("myapp://login", { source: "notification" });
    await pause(10);
    stop();
    expect(events.map(({ kind, to, source }) => ({ kind, to, source }))).toEqual([
      { kind: "navigate", to: "/login", source: "notification" },
    ]);
  });
});
