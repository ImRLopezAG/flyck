import "../../test/register";
import { describe, expect, it, vi } from "vite-plus/test";
import { createMiddleware } from "../middleware/createMiddleware";
import { redirect } from "../middleware/redirect";
import { createRouter, type AnyFlyck } from "../router/createRouter";
import { createRootRoute, createRoute } from "../router/route";
import { screenOptions, slotDefaultOptions } from "../native/screenOptions";
import { attachSlots } from "./slotRouter";

const settle = (ms = 20) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * The app: `__root` → `_authed` (auth middleware) → `notes`, `notes/$id`, `settings`, plus `login`.
 * A `@player` slot under `_authed` with `queue`, `broken` (loader throws) and `slow` routes.
 */
function setup() {
  const calls: string[] = [];
  const session = { user: "ada" as string | null };
  const global = createMiddleware().handler(({ next }) => {
    calls.push("global");
    return next();
  });
  const auth = createMiddleware().handler(({ next }) => {
    calls.push("auth");
    if (session.user === null) throw redirect({ to: "/login" } as never);
    return next({ context: { user: session.user } });
  });
  const root = createRootRoute({ middleware: [global] } as never);
  const authed = createRoute({ getParentRoute: () => root, id: "_authed", middleware: [auth] } as never);
  const children = ["notes", "notes/$id", "settings"].map((path) =>
    createRoute({ getParentRoute: () => authed, path } as never),
  );
  const login = createRoute({ getParentRoute: () => root, path: "login" } as never);
  const router = createRouter({
    routeTree: root.addChildren([authed.addChildren(children), login]),
    initialHref: "/notes/42",
  }) as unknown as AnyFlyck;

  // What the plugin generates for `_authed/@player`: the slot's routes under a stub root.
  const queueLoader = vi.fn(({ context }: { context: { user: string } }) => `queue of ${context.user}`);
  const stub = createRootRoute();
  const queue = createRoute({ getParentRoute: () => stub, path: "queue", loader: queueLoader } as never);
  const broken = createRoute({
    getParentRoute: () => stub,
    path: "broken",
    loader: () => {
      throw new Error("player failed");
    },
  } as never);
  const slow = createRoute({
    getParentRoute: () => stub,
    path: "slow",
    loader: () => new Promise((resolve) => setTimeout(() => resolve("late"), 200)),
  } as never);
  const Default = () => null;
  attachSlots(router, [["/_authed", "player", stub.addChildren([queue, broken, slow]), Default]]);
  const player = router.slots.player!.router;
  const slotTop = () => router.outlets.snapshot().outlets.player!.at(-1)!;
  return { router, player, calls, session, queueLoader, slotTop };
}

describe("slots", () => {
  it("on cold start the slot shows its default; it keeps /queue while the main area navigates", async () => {
    const { router, player, slotTop } = setup();
    await settle();
    // An unmatched location marks the slot's root as not found, which shows the slot's default.
    expect(player.state.matches.map((match) => (match as { _notFound?: boolean })._notFound)).toEqual([true]);
    await router.navigate({ to: "/queue", slot: "player" } as never);
    await settle();
    expect(slotTop().href).toBe("/queue");
    await router.navigate({ to: "/settings" } as never);
    await settle();
    expect(router.state.location.pathname).toBe("/settings");
    expect(player.state.location.pathname).toBe("/queue");
    expect(slotTop().href).toBe("/queue");
  });

  it("a slot navigation runs global, then layout middleware, and its loader reads their context", async () => {
    const { router, calls, queueLoader } = setup();
    await settle();
    calls.length = 0;
    await router.navigate({ to: "/queue", slot: "player" } as never);
    expect(calls).toEqual(["global", "auth"]);
    expect(queueLoader.mock.results.at(-1)?.value).toBe("queue of ada");
  });

  it("logged out, a slot navigation redirects the app and calls no slot loader", async () => {
    const { router, session, queueLoader, slotTop } = setup();
    await settle();
    session.user = null;
    await router.navigate({ to: "/queue", slot: "player" } as never);
    await settle(40);
    expect(queueLoader).not.toHaveBeenCalled();
    expect(router.state.location.pathname).toBe("/login");
    expect(slotTop().href).not.toBe("/queue");
  });

  it("a loader error in the slot is the slot's error while the main area keeps rendering", async () => {
    const { router, player } = setup();
    await settle();
    await router.navigate({ to: "/broken", slot: "player" } as never);
    await settle();
    expect(player.state.matches.at(-1)?.status).toBe("error");
    expect(router.state.matches.every((match) => match.status === "success")).toBe(true);
  });

  it("a slot router takes the app router's navigationFixes", () => {
    const { player } = setup();
    expect(player.navigationFixes).toBe(false);
    const root = createRootRoute();
    const app = createRouter({
      routeTree: root.addChildren([]),
      initialHref: "/",
      navigationFixes: true,
    }) as unknown as AnyFlyck;
    const stub = createRootRoute();
    attachSlots(app, [["__root__", "mini", stub.addChildren([]), undefined]]);
    expect(app.slots.mini!.router.navigationFixes).toBe(true);
  });

  it("a slow slot loader leaves only the slot pending", async () => {
    const { router, player } = setup();
    await settle();
    void router.navigate({ to: "/slow", slot: "player" } as never);
    await settle(50);
    expect(player.state.status).toBe("pending");
    expect(router.state.status).toBe("idle");
    await settle(250);
    expect(player.state.matches.at(-1)?.loaderData).toBe("late");
  });

  it("a slot's default screen hides the stack header; a slot route's screen keeps it", async () => {
    const { router, player, slotTop } = setup();
    await settle();
    expect(screenOptions(player, "player", undefined, slotTop())).toMatchObject({ headerShown: false });
    await player.navigate({ to: "/queue" } as never);
    await settle();
    expect(screenOptions(player, "player", undefined, slotTop())).not.toHaveProperty("headerShown");
    // A main-stack not-found screen is not a slot default and keeps its header.
    await router.navigate({ to: "/missing" } as never);
    await settle();
    const mainTop = router.outlets.snapshot().outlets.main!.at(-1);
    expect(screenOptions(router, "main", undefined, mainTop)).not.toHaveProperty("headerShown");
  });

  it("a slot's screens leave the theme's background out, so the surface behind them shows", async () => {
    const { router, player, slotTop } = setup();
    const theme = {
      colorScheme: "dark",
      colors: { primary: "#0af", card: "#111", text: "#fff", background: "#000" },
    } as never;
    await settle();
    expect(screenOptions(player, "player", undefined, slotTop(), theme)).toMatchObject({
      contentBackgroundColor: "transparent",
    });
    await player.navigate({ to: "/queue" } as never);
    await settle();
    expect(screenOptions(player, "player", undefined, slotTop(), theme)).toMatchObject({
      contentBackgroundColor: "transparent",
    });
    const mainTop = router.outlets.snapshot().outlets.main!.at(-1);
    expect(screenOptions(router, "main", undefined, mainTop, theme)).toMatchObject({ contentBackgroundColor: "#000" });
  });

  it("a slot route that sets the theme's own background colour keeps it", async () => {
    const { player, slotTop } = setup();
    const theme = {
      colorScheme: "dark",
      colors: { primary: "#0af", card: "#111", text: "#fff", background: "#000" },
    } as never;
    await settle();
    await player.navigate({ to: "/queue" } as never);
    await settle();
    const queue = Object.values(player.routesById as Record<string, { options: object }>).find(
      (route) => (route as { path?: string }).path === "queue",
    )!;
    Object.assign(queue.options, { screen: { contentBackgroundColor: "#000" } });
    expect(screenOptions(player, "player", undefined, slotTop(), theme)).toMatchObject({
      contentBackgroundColor: "#000",
    });
  });

  it("a slot's default screen shows the header once its options set a title", () => {
    expect(slotDefaultOptions({ title: "Player" } as never)).toEqual({ headerShown: true, title: "Player" });
    expect(slotDefaultOptions({ title: "Player", headerShown: false } as never)).toEqual({
      headerShown: false,
      title: "Player",
    });
    expect(slotDefaultOptions({ headerTintColor: "red" } as never)).toEqual({ headerTintColor: "red" });
  });
});
