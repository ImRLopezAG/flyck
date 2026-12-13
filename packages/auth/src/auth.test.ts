import "./register";
import { describe, expect, it, vi } from "vite-plus/test";
import { createRouter } from "flyck";
import { createRootRoute, createRoute } from "flyck";
import { createAuth, type AuthAdapter, type AuthSession } from "./createAuth";
import { requireAuth, safeRedirect } from "./requireAuth";
import { observeAuth } from "./session";

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 30));

interface User {
  id: string;
  orgId: string;
}

/** A test adapter: a session in memory, a token that expires, and a refresh it counts. */
function testAdapter(initial: AuthSession<User> | null = null) {
  let session = initial;
  const listeners = new Set<(session: AuthSession<User> | null) => void>();
  const emit = () => {
    for (const listener of listeners) listener(session);
  };
  const state = { refreshes: 0, token: "token-1", expired: false, refreshFails: false };
  const adapter: AuthAdapter<User> = {
    getSession: async () => session,
    signIn: async () => {
      session = { user: { id: "ada", orgId: "org-1" } };
      emit();
      return session;
    },
    signOut: async () => {
      session = null;
      emit();
    },
    getToken: async () => {
      if (session === null) return null;
      if (!state.expired) return state.token;
      state.refreshes += 1;
      await new Promise<void>((resolve) => setTimeout(resolve, 5));
      if (state.refreshFails) {
        session = null;
        emit();
        return null;
      }
      state.expired = false;
      state.token = `token-${state.refreshes + 1}`;
      return state.token;
    },
    onChange: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return { adapter, state };
}

/** `__root` with `auth` → `_authed` (requireAuth) → `chats` / `chats/$id` and `settings`; public `/` and `login`. */
function setup(options: { signedIn?: boolean; navigationFixes?: boolean; initialHref?: string } = {}) {
  const { adapter, state } = testAdapter(options.signedIn === true ? { user: { id: "ada", orgId: "org-1" } } : null);
  const auth = createAuth(adapter);
  const loaderSaw: unknown[] = [];
  const root = createRootRoute({ auth } as never);
  const home = createRoute({ getParentRoute: () => root, path: "/" } as never);
  const login = createRoute({ getParentRoute: () => root, path: "login" } as never);
  const authed = createRoute({
    getParentRoute: () => root,
    id: "_authed",
    middleware: [requireAuth({ redirectTo: "/login" })],
  } as never);
  const chats = createRoute({ getParentRoute: () => authed, path: "chats" } as never);
  const chat = createRoute({
    getParentRoute: () => authed,
    path: "chats/$id",
    loader: async ({ context }: { context: { auth: { user: User; getToken: () => Promise<string | null> } } }) => {
      loaderSaw.push({ orgId: context.auth.user.orgId, token: await context.auth.getToken() });
    },
  } as never);
  const settings = createRoute({ getParentRoute: () => authed, path: "settings" } as never);
  const router = createRouter({
    routeTree: root.addChildren([home, login, authed.addChildren([chats, chat, settings])]),
    initialHref: options.initialHref ?? "/",
    navigationFixes: options.navigationFixes,
    linking: { prefixes: ["myapp://"] },
  } as never);
  const stack = () => router.outlets.snapshot().outlets.main!.map((entry) => entry.href);
  return { auth, adapter, state, router, stack, loaderSaw };
}

describe("createAuth", () => {
  it("publishes only the session summary and never logs adapter secrets", async () => {
    const secret = "private-access-token";
    const { adapter, state } = testAdapter({ user: { id: "ada", orgId: "private-org" } });
    state.token = secret;
    const seen: unknown[] = [];
    const stop = observeAuth((summary) => seen.push(summary));
    const logs = ["log", "info", "warn", "error", "debug"].map((method) =>
      vi.spyOn(console, method as "log").mockImplementation(() => {}),
    );
    try {
      const auth = createAuth(adapter);
      await auth.ready;
      expect(await auth.getToken()).toBe(secret);
      expect(seen).toEqual([{ status: "signedIn", userId: "ada", expiresAt: undefined }]);
      expect(logs.flatMap((log) => log.mock.calls)).toEqual([]);
    } finally {
      stop();
      for (const log of logs) log.mockRestore();
    }
  });

  it("starts loading, then reads the adapter's session", async () => {
    const { adapter } = testAdapter({ user: { id: "ada", orgId: "org-1" } });
    const auth = createAuth(adapter);
    expect(auth.state().status).toBe("loading");
    await auth.ready;
    expect(auth.state()).toMatchObject({ status: "signedIn", user: { id: "ada" } });
  });

  // native-ui — begin
  it("a session that can't be read at launch starts signed out without a warning", async () => {
    const { adapter } = testAdapter();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const auth = createAuth({ ...adapter, getSession: () => Promise.reject(new Error("keychain -34018")) });
    await settle();
    expect(auth.state().status).toBe("signedOut");
    expect(warn).not.toHaveBeenCalled();
    expect(info).toHaveBeenCalledTimes(1);
    expect(info).toHaveBeenCalledWith("flyck: no session could be read; starting signed out.");
    warn.mockRestore();
    info.mockRestore();
  });
  // native-ui — end

  it("a refreshed session of the same user updates the state without notifying", async () => {
    let emit!: (session: AuthSession<User> | null) => void;
    const { adapter } = testAdapter({ user: { id: "ada", orgId: "org-1" } });
    const auth = createAuth({ ...adapter, onChange: (listener) => ((emit = listener), () => {}) });
    await auth.ready;
    const changes: string[] = [];
    auth.subscribe((next) => changes.push(next.status));
    emit({ user: { id: "ada", orgId: "org-1" }, expiresAt: 42 });
    expect(auth.state().session?.expiresAt).toBe(42);
    expect(changes).toEqual([]);
    emit({ user: { id: "bob", orgId: "org-1" } });
    emit(null);
    expect(changes).toEqual(["signedIn", "signedOut"]);
  });

  it("refreshes an expired token once for concurrent callers", async () => {
    const { adapter, state } = testAdapter({ user: { id: "ada", orgId: "org-1" } });
    const auth = createAuth(adapter);
    await auth.ready;
    state.expired = true;
    const tokens = await Promise.all([auth.getToken(), auth.getToken(), auth.getToken()]);
    expect(tokens).toEqual(["token-2", "token-2", "token-2"]);
    expect(state.refreshes).toBe(1);
  });

  it("reports sign-in and sign-out to observers, such as telemetry's identify", async () => {
    const { adapter } = testAdapter();
    const auth = createAuth(adapter);
    const seen: (string | undefined)[] = [];
    const stop = observeAuth((summary) => seen.push(summary.userId));
    await auth.ready;
    await auth.signIn();
    await auth.signOut();
    stop();
    expect(seen).toEqual([undefined, "ada", undefined]);
  });
});

describe("requireAuth", () => {
  it("F10: a signed-out deep link to a protected route goes to /login?redirect=…, then to the target after sign-in", async () => {
    const { auth, router, stack } = setup({ navigationFixes: true });
    await settle();
    expect(await router.openUrl("myapp://chats/7")).toBe(true);
    await settle();
    expect(router.state.location.pathname).toBe("/login");
    expect(router.state.location.search).toEqual({ redirect: "/chats/7" });
    await auth.signIn();
    await settle();
    expect(router.state.location.pathname).toBe("/chats/7");
    expect(stack().at(-1)).toBe("/chats/7");
    expect(stack()).not.toContain("/login?redirect=%2Fchats%2F7");
  });

  it("AE26: signing out resets the stack to login, and back reaches no protected screen", async () => {
    const { auth, router, stack } = setup({ signedIn: true, navigationFixes: true, initialHref: "/chats" });
    await settle();
    await router.navigate({ to: "/chats/$id", params: { id: "7" } } as never);
    await router.navigate({ to: "/settings" } as never);
    await settle();
    await auth.signOut();
    await settle();
    expect(router.state.location.pathname).toBe("/login");
    expect(stack().every((href) => !/^\/(chats|settings)/.test(href))).toBe(true);
    router.history.back();
    await settle();
    expect(router.state.location.pathname).not.toMatch(/^\/(chats|settings)/);
  });

  it("signing in again after a sign-out goes home, not to a stack of the one screen signed out from", async () => {
    const { auth, router, stack } = setup({ signedIn: true, navigationFixes: true, initialHref: "/chats" });
    await settle();
    await router.navigate({ to: "/settings" } as never);
    await settle();
    await auth.signOut();
    await settle();
    expect(router.state.location.search).toEqual({ redirect: "/settings" });
    await auth.signIn();
    await settle();
    expect(router.state.location.pathname).toBe("/");
    expect(stack()).not.toContain("/settings");
  });

  it("a deep link opened after a sign-out still continues to its target after sign-in", async () => {
    const { auth, router } = setup({ signedIn: true, navigationFixes: true, initialHref: "/settings" });
    await settle();
    await auth.signOut();
    await settle();
    expect(await router.openUrl("myapp://chats/7")).toBe(true);
    await settle();
    expect(router.state.location.search).toEqual({ redirect: "/chats/7" });
    await auth.signIn();
    await settle();
    expect(router.state.location.pathname).toBe("/chats/7");
  });

  it("AE28: a loader under requireAuth reads the user and a token refreshed when expired", async () => {
    const { router, state, loaderSaw } = setup({ signedIn: true, initialHref: "/chats" });
    await settle();
    state.expired = true;
    await router.navigate({ to: "/chats/$id", params: { id: "7" } } as never);
    expect(loaderSaw).toEqual([{ orgId: "org-1", token: "token-2" }]);
  });

  it("a token that can no longer be refreshed signs out and leaves the protected screen", async () => {
    const { auth, router, state } = setup({ signedIn: true, navigationFixes: true, initialHref: "/chats" });
    await settle();
    state.expired = true;
    state.refreshFails = true;
    expect(await auth.getToken()).toBeNull();
    await settle();
    expect(auth.state().status).toBe("signedOut");
    expect(router.state.location.pathname).toBe("/login");
  });
});

describe("token refresh across sessions", () => {
  it("a refresh that ends after switching accounts leaves the new session alone", async () => {
    const pending: ((token: string | null) => void)[] = [];
    let session: AuthSession<User> | null = { user: { id: "ada", orgId: "org-1" } };
    const listeners = new Set<(session: AuthSession<User> | null) => void>();
    const auth = createAuth<User>({
      getSession: async () => session,
      signIn: async () => (session = { user: { id: "grace", orgId: "org-2" } }),
      signOut: async () => {
        session = null;
      },
      getToken: () => new Promise((resolve) => pending.push(resolve)),
      onChange: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    });
    await auth.ready;
    const stale = auth.getToken();
    await auth.signOut();
    await auth.signIn();
    const fresh = auth.getToken();
    expect(pending).toHaveLength(2);
    pending[0]!(null);
    expect(await stale).toBeNull();
    expect(auth.state()).toMatchObject({ status: "signedIn", user: { id: "grace" } });
    pending[1]!("token-grace");
    expect(await fresh).toBe("token-grace");
  });
});

describe("safeRedirect", () => {
  it("keeps an in-app path that matches a route, and falls back to home for anything else", async () => {
    const { router } = setup();
    await settle();
    expect(safeRedirect(router as never, "/chats/7?tab=media#top")).toBe("/chats/7?tab=media#top");
    expect(safeRedirect(router as never, "/nowhere/at/all")).toBe("/");
    expect(safeRedirect(router as never, "https://evil.example.com/chats/7")).toBe("/");
    expect(safeRedirect(router as never, "//evil.example.com/chats/7")).toBe("/");
    expect(safeRedirect(router as never, "/\\evil.example.com")).toBe("/");
    expect(safeRedirect(router as never, "otherapp://chats/7")).toBe("/");
    expect(safeRedirect(router as never, 42)).toBe("/");
  });

  it("sends a sign-in whose redirect points outside the app to home", async () => {
    const { auth, router } = setup();
    await settle();
    await router.navigate({ to: "/login", search: { redirect: "https://evil.example.com" } } as never);
    const navigate = vi.spyOn(router, "navigate");
    await auth.signIn();
    await settle();
    expect(navigate).toHaveBeenCalledWith(expect.objectContaining({ href: "/" }));
    expect(router.state.location.pathname).toBe("/");
  });
});
