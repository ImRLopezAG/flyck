import "../../test/register";
import { notFound } from "@tanstack/router-core";
import { describe, expect, it, vi } from "vite-plus/test";
import { visibleNativeKeys } from "../native/reconciler";
import { createRouter } from "../router/createRouter";
import { createRootRoute, createRoute } from "../router/route";
import { createMiddleware } from "./createMiddleware";
import { redirect } from "./redirect";

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 20));

/**
 * `__root` → `_authed` (layout) → `notes` / `notes/$id`, plus a public `login` and `about`.
 * Global middleware on `__root`, auth middleware on `_authed`, and a note middleware on the leaf.
 */
function setup(options: { navigationFixes?: boolean; slowAuthMs?: number } = {}) {
  const calls: string[] = [];
  const session = { user: { id: "u1" } as { id: string } | null };
  const global = createMiddleware().handler(({ next }) => {
    calls.push("global");
    return next({ context: { requestId: 1 } });
  });
  const auth = createMiddleware().handler(async ({ next }) => {
    calls.push("auth");
    if (options.slowAuthMs !== undefined) await new Promise<void>((resolve) => setTimeout(resolve, options.slowAuthMs));
    if (session.user === null) throw redirect({ to: "/login" } as never);
    return next({ context: { user: session.user } });
  });
  const noteMiddleware = createMiddleware().handler(({ next, params }) => {
    calls.push("note");
    if (params.id === "missing") throw notFound();
    return next();
  });
  const noteLoader = vi.fn(({ context, params }: { context: { user: { id: string } }; params: { id: string } }) => ({
    owner: context.user.id,
    id: params.id,
  }));
  const root = createRootRoute({ middleware: [global] } as never);
  const authed = createRoute({ getParentRoute: () => root, id: "_authed", middleware: [auth] } as never);
  const notes = createRoute({ getParentRoute: () => authed, path: "notes" } as never);
  const note = createRoute({
    getParentRoute: () => authed,
    path: "notes/$id",
    middleware: [noteMiddleware],
    loader: noteLoader,
    notFoundComponent: () => null,
  } as never);
  const login = createRoute({ getParentRoute: () => root, path: "login" } as never);
  const about = createRoute({ getParentRoute: () => root, path: "about" } as never);
  // "Log in to continue": a logged-out user is shown login over the screen they are on.
  const compose = createRoute({
    getParentRoute: () => root,
    path: "compose",
    beforeLoad: () => {
      if (session.user === null) throw redirect({ to: "/login", presentation: "modal" } as never);
    },
  } as never);
  const routeTree = root.addChildren([authed.addChildren([notes, note]), login, about, compose]);
  const router = createRouter({
    routeTree,
    initialHref: "/notes",
    navigationFixes: options.navigationFixes,
    defaultPendingMs: 10,
  } as never);
  const stack = () => router.outlets.snapshot().outlets.main!;
  return { router, calls, session, noteLoader, stack };
}

describe("middleware", () => {
  it("runs __root's middleware once per navigation, before layout middleware, before the route's own", async () => {
    const { router, calls } = setup();
    await settle();
    calls.length = 0;
    await router.navigate({ to: "/notes/$id", params: { id: "42" } } as never);
    expect(calls).toEqual(["global", "auth", "note"]);
    calls.length = 0;
    router.history.back();
    await settle();
    expect(calls).toEqual(["global", "auth"]);
  });

  it("a loader under _authed reads the context its middleware added", async () => {
    const { router, noteLoader } = setup();
    await router.navigate({ to: "/notes/$id", params: { id: "42" } } as never);
    expect(noteLoader.mock.results.at(-1)?.value).toEqual({ owner: "u1", id: "42" });
  });

  it("a middleware that throws redirect() stops later middleware and loaders", async () => {
    const { router, calls, session, noteLoader } = setup();
    await settle();
    session.user = null;
    calls.length = 0;
    noteLoader.mockClear();
    await router.navigate({ to: "/notes/$id", params: { id: "42" } } as never);
    await settle();
    expect(calls).toEqual(["global", "auth", "global"]);
    expect(noteLoader).not.toHaveBeenCalled();
    expect(router.state.location.pathname).toBe("/login");
  });

  it("a middleware that throws notFound() renders the not-found state", async () => {
    const { router } = setup();
    await router.navigate({ to: "/notes/$id", params: { id: "missing" } } as never);
    expect(router.state.matches.some((match) => match.status === "notFound")).toBe(true);
  });

  it("a handler that does not return next() fails clearly", async () => {
    const bad = createMiddleware().handler((() => undefined) as never);
    const root = createRootRoute({ middleware: [bad] } as never);
    const router = createRouter({ routeTree: root.addChildren([]), initialHref: "/" } as never);
    await settle();
    expect(String(router.state.matches[0]?.error)).toMatch(/must return the result of next\(\)/);
  });

  it("dependencies run first, once each, and their context reaches the handler", async () => {
    const seen: unknown[] = [];
    const a = createMiddleware().handler(({ next }) => next({ context: { a: 1 } }));
    const b = createMiddleware()
      .middleware([a])
      .handler(({ next, context }) => {
        seen.push(context.a);
        return next({ context: { b: 2 } });
      });
    const root = createRootRoute({ middleware: [a, b] } as never);
    const leaf = createRoute({
      getParentRoute: () => root,
      path: "/",
      loader: ({ context }: { context: object }) => seen.push(context),
    } as never);
    createRouter({ routeTree: root.addChildren([leaf]), initialHref: "/" } as never);
    await settle();
    expect(seen).toEqual([1, expect.objectContaining({ a: 1, b: 2 })]);
  });
});

describe("redirects", () => {
  it("a modal redirect presents its target over the stack, and dismissing it leaves the stack unchanged", async () => {
    const { router, session, stack } = setup();
    await router.navigate({ to: "/about" } as never);
    await settle();
    const before = stack().map((entry) => entry.href);
    session.user = null;
    await router.navigate({ to: "/compose" } as never);
    await settle();
    expect(stack().map((entry) => [entry.href, entry.modal === true])).toEqual([
      ...before.map((href) => [href, false]),
      ["/login", true],
    ]);
    router.outlets.nativePopped("main", 1);
    await settle();
    expect(stack().map((entry) => entry.href)).toEqual(before);
  });

  it("with navigation fixes on, logout resets to /login and back reaches no protected screen", async () => {
    const { router, session, stack } = setup({ navigationFixes: true });
    await settle();
    await router.navigate({ to: "/notes/$id", params: { id: "42" } } as never);
    await settle();
    session.user = null;
    await router.invalidate();
    await settle();
    expect(stack().map((entry) => entry.href)).toEqual(["/login"]);
    expect(router.history.canGoBack()).toBe(false);
  });

  it("with navigation fixes off, logout replaces the top screen only and forgets protected data", async () => {
    const { router, session, stack } = setup();
    await settle();
    await router.navigate({ to: "/notes/$id", params: { id: "42" } } as never);
    await router.navigate({ to: "/about" } as never);
    await router.navigate({ to: "/notes/$id", params: { id: "7" } } as never);
    await settle();
    session.user = null;
    await router.invalidate();
    await settle();
    const entries = stack();
    expect(entries.map((entry) => entry.href)).toEqual(["/notes", "/notes/42", "/about", "/login"]);
    // Screens behind the auth middleware keep no data; the public one keeps its own.
    expect(entries.map((entry) => entry.matches !== undefined)).toEqual([false, false, true, true]);
  });

  it("with navigation fixes off, going back to a forgotten screen runs its middleware again", async () => {
    const { router, session, stack, calls } = setup();
    await settle();
    await router.navigate({ to: "/notes/$id", params: { id: "42" } } as never);
    await settle();
    session.user = null;
    await router.invalidate();
    await settle();
    calls.length = 0;
    // The user swipes back from /login to the forgotten /notes/42.
    router.outlets.nativePopped("main", 1);
    await settle();
    expect(calls).toContain("auth");
    expect(router.state.location.pathname).toBe("/login");
    expect(stack().every((entry) => entry.href === "/login" || entry.matches === undefined)).toBe(true);
  });

  it("a middleware slower than pendingMs that redirects never shows the protected screen", async () => {
    const { router, session, stack } = setup({ slowAuthMs: 60 });
    await settle();
    await new Promise<void>((resolve) => setTimeout(resolve, 80));
    session.user = null;
    const shown = new Set<string>();
    const stop = router.outlets.subscribe(() => {
      for (const key of visibleNativeKeys(stack())) {
        const entry = stack().find((candidate) => candidate.nativeKey === key);
        if (entry !== undefined) shown.add(entry.href);
      }
    });
    await router.navigate({ to: "/notes/$id", params: { id: "42" } } as never);
    await new Promise<void>((resolve) => setTimeout(resolve, 150));
    stop();
    expect(shown.has("/notes/42")).toBe(false);
    expect(router.state.location.pathname).toBe("/login");
  });
});
