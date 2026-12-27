import "./register";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createRouter } from "flyck";
import { createRootRoute, createRoute } from "flyck";
import { reportAppState, resetAppStates } from "flyck/kit";
import { biometrics, BiometricError, biometricsBackend, setBiometricsBackend } from "./biometrics";
import { createAuth, type AuthAdapter, type AuthSession } from "./createAuth";
import { toMilliseconds } from "./lock/duration";
import { mockBiometrics, type MockBiometrics } from "@flyck/auth/testing";
import { secureStore } from "./native";
import { requireAuth } from "./requireAuth";
import { sessionAdapter } from "./adapter-session";

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 30));

interface User {
  id: string;
}

let mock: MockBiometrics | undefined;
const useMock = (...args: Parameters<typeof mockBiometrics>) => (mock = mockBiometrics(...args));
afterEach(() => {
  mock?.restore();
  mock = undefined;
  resetAppStates();
});

function adapter(initial: AuthSession<User> | null) {
  let session = initial;
  const listeners = new Set<(session: AuthSession<User> | null) => void>();
  const value: AuthAdapter<User> = {
    getSession: async () => session,
    signIn: async () => (session = { user: { id: "ada" } }),
    signOut: async () => {
      session = null;
    },
    getToken: async () => (session === null ? null : "token"),
    onChange: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return value;
}

/** `__root` with a biometric lock → home, login, `_authed/notes` and `_authed/payments` (`biometric: true`). */
function setup(
  options: {
    signedIn?: boolean;
    initialHref?: string;
    lockAfter?: number;
    lockRoute?: string;
    now?: () => number;
    enabled?: () => boolean;
  } = {},
) {
  const auth = createAuth(adapter(options.signedIn === false ? null : { user: { id: "ada" } }), {
    biometric: {
      enabled: options.enabled ?? (() => true),
      lockAfter: options.lockAfter ?? 5 * 60_000,
      lockRoute: options.lockRoute,
      prompt: "Unlock Notes",
    },
    now: options.now,
  } as never);
  const loaded: string[] = [];
  const root = createRootRoute({ auth } as never);
  const home = createRoute({ getParentRoute: () => root, path: "/" } as never);
  const login = createRoute({ getParentRoute: () => root, path: "login" } as never);
  const locked = createRoute({ getParentRoute: () => root, path: "locked" } as never);
  const authed = createRoute({
    getParentRoute: () => root,
    id: "_authed",
    middleware: [requireAuth({ redirectTo: "/login" })],
  } as never);
  const notes = createRoute({
    getParentRoute: () => authed,
    path: "notes",
    loader: () => void loaded.push("notes"),
  } as never);
  const payments = createRoute({
    getParentRoute: () => authed,
    path: "payments",
    biometric: true,
    loader: () => void loaded.push("payments"),
  } as never);
  const router = createRouter({
    routeTree: root.addChildren([home, login, locked, authed.addChildren([notes, payments])]),
    initialHref: options.initialHref ?? "/notes",
    navigationFixes: true,
    linking: { prefixes: ["myapp://"] },
  } as never);
  const lock = (auth as unknown as { lock: import("./lock/createLock").BiometricLock }).lock;
  return { auth, router, loaded, lock };
}

describe("biometrics", () => {
  it("reports the device's status and maps prompt outcomes", async () => {
    useMock({ status: { type: "fingerprint" } });
    expect(await biometrics.status()).toEqual({ available: true, enrolled: true, type: "fingerprint" });
    mock!.next("cancel", "lockout");
    expect(await biometrics.authenticate({ prompt: "Pay" })).toBe("cancel");
    expect(await biometrics.authenticate({ prompt: "Pay" })).toBe("lockout");
    expect(await biometrics.authenticate({ prompt: "Pay" })).toBe("success");
    expect(mock!.prompts).toEqual(["Pay", "Pay", "Pay"]);
  });

  it("reports unavailable when nothing is enrolled", async () => {
    useMock({ status: { enrolled: false } });
    expect(await biometrics.authenticate({ prompt: "Pay" })).toBe("unavailable");
  });
});

describe("secureStore with requireBiometric", () => {
  it("reads a protected value through the prompt, and rejects a cancelled prompt", async () => {
    useMock();
    await secureStore.set("refresh", "r-1", { requireBiometric: true });
    expect(await secureStore.get("refresh", { prompt: "Sign in" })).toBe("r-1");
    mock!.next("cancel");
    await expect(secureStore.get("refresh", { prompt: "Sign in" })).rejects.toBeInstanceOf(BiometricError);
  });

  it("resolves undefined once a new enrollment invalidated the value", async () => {
    useMock();
    await secureStore.set("refresh", "r-1", { requireBiometric: true });
    mock!.changeEnrollment();
    expect(await secureStore.get("refresh", { prompt: "Sign in" })).toBeUndefined();
  });
});

describe("lockAfter", () => {
  it("reads milliseconds and short duration strings, and refuses a typo", () => {
    expect(toMilliseconds(1500)).toBe(1500);
    expect(toMilliseconds("30s")).toBe(30_000);
    expect(toMilliseconds("5m")).toBe(300_000);
    expect(() => toMilliseconds("5 minutes" as never)).toThrow(/duration/);
  });
});

describe("biometric lock", () => {
  it("cold start: a cancelled prompt keeps the protected screen from loading; a match then resolves the last route", async () => {
    useMock();
    mock!.next("cancel");
    const first = setup();
    await settle();
    // A fresh install has no unlock item yet: the first start authenticates and writes it.
    expect(mock!.prompts).toEqual(["Unlock Notes"]);
    expect(first.lock.status()).toBe("locked");
    expect(first.loaded).toEqual([]);
    expect(first.router.state.status).not.toBe("idle");
    expect(await first.lock.unlock()).toBe("success");
    await settle();
    expect(first.lock.status()).toBe("unlocked");
    expect(first.router.state.location.pathname).toBe("/notes");
    expect(first.loaded).toEqual(["notes"]);
  });

  it("a signed-out start never prompts", async () => {
    useMock();
    const { router, lock } = setup({ signedIn: false, initialHref: "/" });
    await settle();
    expect(mock!.prompts).toEqual([]);
    expect(lock.status()).toBe("unlocked");
    expect(router.state.location.pathname).toBe("/");
  });

  it("locks after lockAfter in the background, with the app switcher covered, and not before", async () => {
    useMock();
    let now = 0;
    const { router, lock } = setup({ now: () => now });
    await settle();
    expect(lock.status()).toBe("unlocked");
    // Covered from the moment a session sits behind the lock, so the switcher snapshot is obscured.
    expect(mock!.shield.enabled).toBe(true);
    reportAppState(router.windowId, "background");
    now += 4 * 60_000;
    reportAppState(router.windowId, "active");
    expect(lock.status()).toBe("unlocked");
    reportAppState(router.windowId, "background");
    now += 6 * 60_000;
    mock!.next("cancel");
    reportAppState(router.windowId, "active");
    expect(lock.status()).toBe("locked");
    await settle();
    expect(lock.status()).toBe("locked");
    // The prompt's own dismissal makes the app active again, which must not ask again.
    const asked = mock!.prompts.length;
    reportAppState(router.windowId, "inactive");
    reportAppState(router.windowId, "active");
    await settle();
    expect(mock!.prompts.length).toBe(asked);
    expect(await lock.unlock()).toBe("success");
    expect(lock.status()).toBe("unlocked");
    expect(router.state.location.pathname).toBe("/notes");
  });

  it("an enrollment change ends the session and sends the user through requireAuth to login", async () => {
    useMock();
    let now = 0;
    const { auth, router, lock } = setup({ now: () => now });
    await settle();
    mock!.changeEnrollment();
    reportAppState(router.windowId, "background");
    now += 10 * 60_000;
    reportAppState(router.windowId, "active");
    await settle();
    expect(auth.state().status).toBe("signedOut");
    expect(lock.status()).toBe("unlocked");
    expect(mock!.shield.enabled).toBe(false);
    expect(router.state.location.pathname).toBe("/login");
  });

  it("with lockRoute, a locked start redirects there and an unlock continues to the target", async () => {
    useMock();
    mock!.next("cancel");
    const { router, lock, loaded } = setup({ lockRoute: "/locked" });
    await settle();
    expect(router.state.location.pathname).toBe("/locked");
    expect(router.state.location.search).toEqual({ redirect: "/notes" });
    expect(loaded).toEqual([]);
    await lock.unlock();
    await settle();
    expect(router.state.location.pathname).toBe("/notes");
  });

  it.each(["/locked/", "/locked"])(
    "a lockRoute of %s is recognised once it shows, on a start and on a later lock",
    async (lockRoute) => {
      useMock();
      mock!.next("cancel");
      const { router, lock, loaded } = setup({ lockRoute });
      await settle();
      expect(router.state.location.pathname).toBe("/locked");
      expect(router.state.location.search).toEqual({ redirect: "/notes" });
      expect(loaded).toEqual([]);
      await lock.unlock();
      await settle();
      expect(router.state.location.pathname).toBe("/notes");
      lock.lock();
      await settle();
      expect(router.state.location.pathname).toBe("/locked");
      await lock.unlock();
      await settle();
      expect(router.state.location.pathname).toBe("/notes");
    },
  );

  it("signing in with the lock on protects the session; signing out drops it", async () => {
    useMock();
    const { auth } = setup({ signedIn: false, initialHref: "/" });
    await settle();
    await auth.signIn();
    expect(mock!.items.has("flyck.unlock")).toBe(true);
    expect(mock!.shield.enabled).toBe(true);
    await auth.signOut();
    expect(mock!.items.has("flyck.unlock")).toBe(false);
    expect(mock!.shield.enabled).toBe(false);
  });

  it("a failed protected write at sign-in still resolves signed in, with the shield up", async () => {
    useMock();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const auth = createAuth(adapter(null), { biometric: { enabled: () => true } });
    await auth.ready;
    setBiometricsBackend({
      ...biometricsBackend(),
      setProtected: async () => {
        throw new Error("keychain write failed");
      },
    });
    await expect(auth.signIn()).resolves.toMatchObject({ status: "signedIn" });
    expect(mock!.shield.enabled).toBe(true);
    warn.mockRestore();
  });

  it("with the lock off, nothing prompts or covers", async () => {
    useMock();
    const { lock } = setup({ enabled: () => false });
    await settle();
    expect(mock!.prompts).toEqual([]);
    expect(lock.status()).toBe("unlocked");
    expect(mock!.shield.enabled).toBe(false);
  });
});

describe("biometric routes", () => {
  it("asks on every entry, even while unlocked; a cancel leaves the user where they were", async () => {
    useMock();
    const { router, loaded } = setup();
    await settle();
    const before = mock!.prompts.length;
    await router.navigate({ to: "/payments" } as never);
    await settle();
    expect(router.state.location.pathname).toBe("/payments");
    await router.navigate({ to: "/notes" } as never);
    await settle();
    mock!.next("cancel");
    await router.navigate({ to: "/payments" } as never);
    await settle();
    expect(mock!.prompts.length - before).toBe(2);
    expect(router.state.location.pathname).toBe("/notes");
    expect(loaded.filter((name) => name === "payments")).toEqual(["payments"]);
  });

  it("asks for a deep link too, and a cancelled deep link lands on home", async () => {
    useMock();
    const { router, loaded } = setup({ initialHref: "/" });
    await settle();
    const before = mock!.prompts.length;
    mock!.next("cancel");
    await router.openUrl("myapp://payments");
    await settle();
    expect(mock!.prompts.length - before).toBe(1);
    expect(router.state.location.pathname).toBe("/");
    expect(loaded).not.toContain("payments");
  });

  it("a reload of the open route does not ask again", async () => {
    useMock();
    const { router } = setup();
    await settle();
    await router.navigate({ to: "/payments" } as never);
    await settle();
    const asked = mock!.prompts.length;
    await router.invalidate();
    await settle();
    expect(mock!.prompts.length).toBe(asked);
  });
});

describe("biometric lock with an adapter's credentials", () => {
  const far = () => Date.now() + 3_600_000;
  function tokenAdapter(log: string[] = []) {
    let rotation = 0;
    return sessionAdapter<User>({
      storageKey: "test.session",
      login: async () => ({
        session: { user: { id: "ada" }, expiresAt: Date.now() - 1 },
        accessToken: "access-0",
        refreshToken: "refresh-0",
      }),
      refresh: async (stored) => {
        log.push(`refresh with ${stored.refreshToken}`);
        rotation += 1;
        return {
          session: { user: { id: "ada" }, expiresAt: far() },
          accessToken: `access-${rotation}`,
          refreshToken: `refresh-${rotation}`,
        };
      },
      logout: async () => {},
    });
  }
  const options = (enabled = () => true) => ({ biometric: { enabled, prompt: "Unlock Notes" } }) as never;
  const stored = () => [...mock!.secureItems.values(), ...mock!.items.values()].join(" ");
  const plain = () => [...mock!.secureItems.values()].join(" ");

  it("stores the session's tokens behind biometrics, never in ordinary storage", async () => {
    useMock();
    const auth = createAuth(tokenAdapter(), options());
    await auth.ready;
    await auth.signIn();
    expect(await auth.getToken()).toBe("access-1");
    expect(stored()).toContain("refresh-1");
    expect(plain()).not.toContain("refresh-");
    expect(plain()).not.toContain("access-");
  });

  it("holds getToken and refreshes while locked, and releases them after the unlock", async () => {
    useMock();
    const log: string[] = [];
    const auth = createAuth(tokenAdapter(log), options());
    await auth.ready;
    await auth.signIn();
    const lock = auth.lock!;
    lock.lock();
    let token: string | null | undefined;
    void auth.getToken().then((value) => (token = value));
    await settle();
    expect(token).toBeUndefined();
    expect(log).toEqual([]);
    expect(await lock.unlock()).toBe("success");
    await settle();
    expect(token).toBe("access-1");
    expect(log).toEqual(["refresh with refresh-0"]);
  });

  it("cold start: the tokens are read through the prompt, and a cancel keeps them locked", async () => {
    useMock();
    const first = createAuth(tokenAdapter(), options());
    await first.ready;
    await first.signIn();
    await first.getToken();
    const prompts = mock!.prompts.length;
    mock!.next("cancel");
    const auth = createAuth(tokenAdapter(), options());
    await auth.ready;
    expect(mock!.prompts.length - prompts).toBe(1);
    expect(auth.state().status).toBe("signedIn");
    expect(auth.lock!.status()).toBe("locked");
    let token: string | null | undefined;
    void auth.getToken().then((value) => (token = value));
    await settle();
    expect(token).toBeUndefined();
    expect(await auth.lock!.unlock()).toBe("success");
    await settle();
    expect(token).toBe("access-1");
  });

  it("an enrollment change leaves no readable credentials and signs out", async () => {
    useMock();
    const first = createAuth(tokenAdapter(), options());
    await first.ready;
    await first.signIn();
    await first.getToken();
    mock!.changeEnrollment();
    const auth = createAuth(tokenAdapter(), options());
    await auth.ready;
    await settle();
    expect(auth.state().status).toBe("signedOut");
    expect(await auth.getToken()).toBeNull();
    expect(stored()).not.toContain("refresh-");
  });

  it("turning the lock off moves the tokens out and deletes the protected copy; on again moves them back", async () => {
    useMock();
    let enabled = true;
    const auth = createAuth(
      tokenAdapter(),
      options(() => enabled),
    );
    await auth.ready;
    await auth.signIn();
    await auth.getToken();
    enabled = false;
    await auth.lock!.refresh();
    expect([...mock!.items.values()].join(" ")).not.toContain("refresh-");
    expect(plain()).toContain("refresh-1");
    enabled = true;
    await auth.lock!.refresh();
    expect(plain()).not.toContain("refresh-");
    expect([...mock!.items.values()].join(" ")).toContain("refresh-1");
  });

  it("an unprotected session from before the lock was on moves behind biometrics on the first unlock", async () => {
    useMock();
    let enabled = false;
    const first = createAuth(
      tokenAdapter(),
      options(() => enabled),
    );
    await first.ready;
    await first.signIn();
    await first.getToken();
    expect(plain()).toContain("refresh-1");
    enabled = true;
    const auth = createAuth(
      tokenAdapter(),
      options(() => enabled),
    );
    await auth.ready;
    expect(auth.lock!.status()).toBe("unlocked");
    expect(plain()).not.toContain("refresh-");
    expect(await auth.getToken()).toBe("access-1");
  });

  it("a sign-out while the unlock's read is still returning stays signed out, sends no refresh and survives a cold start", async () => {
    useMock();
    const log: string[] = [];
    const auth = createAuth(tokenAdapter(log), options());
    await auth.ready;
    await auth.signIn();
    const lock = auth.lock!;
    lock.lock();
    // The prompt passed and the native read returned; its continuation is late.
    const backend = biometricsBackend();
    let release!: () => void;
    const late = new Promise<void>((resolve) => (release = resolve));
    let reached!: () => void;
    const read = new Promise<void>((resolve) => (reached = resolve));
    setBiometricsBackend({
      ...backend,
      getProtected: async (key, prompt) => {
        const result = await backend.getProtected(key, prompt);
        reached();
        await late;
        return result;
      },
    });
    const unlocking = lock.unlock();
    await read;
    await auth.signOut();
    release();
    await unlocking;
    expect(await auth.getToken()).toBeNull();
    expect(auth.state().status).toBe("signedOut");
    expect(log).toEqual([]);
    expect(stored()).toBe("");
    const again = createAuth(tokenAdapter(log), options());
    await again.ready;
    expect(again.state().status).toBe("signedOut");
  });
});

describe("a protected item left by another session", () => {
  const userAdapter = (id: string) =>
    sessionAdapter<User>({
      storageKey: "stale.session",
      login: async () => ({
        session: { user: { id }, expiresAt: Date.now() + 3_600_000 },
        accessToken: `access-${id}`,
        refreshToken: `refresh-${id}`,
      }),
      refresh: async () => null,
      logout: async () => {},
    });
  const options = (enabled: () => boolean) => ({ biometric: { enabled, prompt: "Unlock" } }) as never;

  it("reads enabled() inside ready, so a setting hydrated after createAuth still opens the protected item", async () => {
    useMock();
    const first = createAuth(
      userAdapter("ada"),
      options(() => true),
    );
    await first.ready;
    await first.signIn();
    let hydrated = false;
    const auth = createAuth(
      userAdapter("ada"),
      options(() => hydrated),
    );
    hydrated = true;
    await auth.ready;
    expect(auth.state().status).toBe("signedIn");
    expect(await auth.getToken()).toBe("access-ada");
  });

  it("a signed-out start deletes it, so a later user never unlocks into it", async () => {
    useMock();
    const first = createAuth(
      userAdapter("ada"),
      options(() => true),
    );
    await first.ready;
    await first.signIn();
    // The summary is lost, as if the setting read false at cold start.
    for (const key of mock!.secureItems.keys()) await secureStore.delete(key);
    const second = createAuth(
      userAdapter("bob"),
      options(() => false),
    );
    await second.ready;
    expect(second.state().status).toBe("signedOut");
    expect([...mock!.items.values()].join(" ")).not.toContain("refresh-ada");
  });

  it("an unlocked item whose user differs from the session shown is refused", async () => {
    useMock();
    const first = createAuth(
      userAdapter("ada"),
      options(() => true),
    );
    await first.ready;
    await first.signIn();
    await secureStore.set("stale.session.session", JSON.stringify({ session: { user: { id: "bob" } } }));
    const auth = createAuth(
      userAdapter("bob"),
      options(() => true),
    );
    await auth.ready;
    await settle();
    expect(auth.state().status).toBe("signedOut");
    expect(await auth.getToken()).toBeNull();
    expect([...mock!.items.values()].join(" ")).not.toContain("refresh-ada");
  });
});

describe("the built-in lock screen above sheets and toasts", () => {
  it("puts a native lock screen above everything before the app switcher cover goes, and keeps it until the unlock", async () => {
    useMock();
    let now = 0;
    const { router, lock } = setup({ now: () => now });
    await settle();
    reportAppState(router.windowId, "background");
    now += 6 * 60_000;
    mock!.next("cancel");
    reportAppState(router.windowId, "active");
    await settle();
    expect(lock.status()).toBe("locked");
    const releases = mock!.shield.releases;
    // What the built-in lock screen does once it shows.
    lock.presented({ title: "Locked", action: "Unlock", dark: false });
    expect(mock!.cover).toMatchObject({ title: "Locked", action: "Unlock" });
    expect(mock!.shield.releases).toBe(releases + 1);
    // A cancelled prompt from the native screen's button leaves everything covered.
    mock!.next("cancel");
    mock!.cover!.unlock();
    await settle();
    expect(lock.status()).toBe("locked");
    expect(mock!.cover).toBeDefined();
    mock!.cover!.unlock();
    await settle();
    expect(lock.status()).toBe("unlocked");
    expect(mock!.cover).toBeUndefined();
  });

  it("with a lockRoute, the app's own lock route shows and no native screen covers it", async () => {
    useMock();
    const { lock } = setup({ lockRoute: "/locked" });
    await settle();
    lock.lock();
    lock.presented();
    expect(mock!.cover).toBeUndefined();
  });
});
