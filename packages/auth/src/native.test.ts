import "./register";
import { NitroModules } from "nitro-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createRootRoute, createRoute } from "flyck";
import { createRouter } from "flyck";
import { authRequest, openAuthSession, pkce, pkceChallenge, secureStore, setSecureItemsBackend } from "./native";
import { registerAuthCallbacks } from "./callbacks";
import { setIncomingUrlSource } from "flyck/kit";
import { mockBiometrics } from "./mockBiometrics";

/** A stand-in for the native module: an in-memory secure store and a scripted auth browser. */
class FakeAuthNative {
  static items = new Map<string, string>();
  static browser: (url: string, callbackUrl: string) => Promise<string | undefined> = () => new Promise(() => {});
  secureGet = async (key: string) => FakeAuthNative.items.get(key);
  secureSet = async (key: string, value: string) => void FakeAuthNative.items.set(key, value);
  secureDelete = async (key: string) => void FakeAuthNative.items.delete(key);
  secureDeleteCopy = async (key: string, protectedCopy: boolean) =>
    void (protectedCopy || FakeAuthNative.items.delete(key));
  openAuthSession = (url: string, callbackUrl: string) => FakeAuthNative.browser(url, callbackUrl);
  static requests: { method: string; body: string | undefined }[] = [];
  request = async (_url: string, method: string, _headers: string, body: string | undefined) => {
    FakeAuthNative.requests.push({ method, body });
    return JSON.stringify({ status: 200, headers: {}, body: "" });
  };
}

beforeEach(() => {
  FakeAuthNative.items.clear();
  vi.spyOn(NitroModules, "getHybridClass").mockReturnValue(FakeAuthNative as never);
});
afterEach(() => vi.restoreAllMocks());

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 20));

describe("pkce", () => {
  it("derives the RFC 7636 appendix B challenge from its verifier", () => {
    expect(pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    );
  });

  it("returns a fresh 43-character base64url verifier with its S256 challenge", () => {
    const first = pkce();
    const second = pkce();
    expect(first.verifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(first.challenge).toBe(pkceChallenge(first.verifier));
    expect(first.method).toBe("S256");
    expect(second.verifier).not.toBe(first.verifier);
  });
});

describe("authRequest", () => {
  it("sends no body for a GET or HEAD with an empty or absent body", async () => {
    FakeAuthNative.requests = [];
    await authRequest("https://a.test", "GET", "{}", "");
    await authRequest("https://a.test", "head", "{}", undefined);
    await authRequest("https://a.test", "POST", "{}", "");
    expect(FakeAuthNative.requests).toEqual([
      { method: "GET", body: undefined },
      { method: "head", body: undefined },
      { method: "POST", body: "" },
    ]);
  });

  it("rejects a GET or HEAD with a body before it reaches the transport", async () => {
    FakeAuthNative.requests = [];
    await expect(authRequest("https://a.test", "GET", "{}", "{}")).rejects.toThrow(/GET request cannot have a body/);
    await expect(authRequest("https://a.test", "HEAD", "{}", "x")).rejects.toThrow(/HEAD request cannot have a body/);
    expect(FakeAuthNative.requests).toEqual([]);
  });
});

describe("openAuthSession", () => {
  it("resolves to the callback URL the browser was redirected to", async () => {
    FakeAuthNative.browser = async (_url, callback) => `${callback}?code=abc&state=xyz`;
    await expect(
      openAuthSession("https://id.example.com/authorize", { callback: "myapp://auth/callback" }),
    ).resolves.toBe("myapp://auth/callback?code=abc&state=xyz");
  });

  it("resolves 'cancel' when the user closes the browser", async () => {
    FakeAuthNative.browser = async () => undefined;
    await expect(
      openAuthSession("https://id.example.com/authorize", { callback: "myapp://auth/callback" }),
    ).resolves.toBe("cancel");
  });

  it("rejects a redirect that is not under the callback URL", async () => {
    FakeAuthNative.browser = async () => "myapp://auth/callbackevil?code=abc";
    await expect(
      openAuthSession("https://id.example.com/authorize", { callback: "myapp://auth/callback" }),
    ).rejects.toThrow(/callback/);
  });

  it("consumes a callback URL the app is opened with, which never reaches routing", async () => {
    FakeAuthNative.browser = () => new Promise(() => {});
    const root = createRootRoute();
    const home = createRoute({ getParentRoute: () => root, path: "/" });
    const callback = createRoute({ getParentRoute: () => root, path: "auth/callback" });
    const router = createRouter({
      routeTree: root.addChildren([home, callback]),
      initialHref: "/",
      linking: { prefixes: ["myapp://"] },
    } as never);
    await settle();
    const pending = openAuthSession("https://id.example.com/authorize", { callback: "myapp://auth/callback" });
    // Android hands the redirect to the activity, which forwards it to the router.
    expect(await router.openUrl("myapp://auth/callback?code=abc")).toBe(false);
    await expect(pending).resolves.toBe("myapp://auth/callback?code=abc");
    expect(router.state.location.pathname).toBe("/");
    // A late duplicate of the same callback does not route either.
    expect(await router.openUrl("myapp://auth/callback?code=abc")).toBe(false);
    expect(router.state.location.pathname).toBe("/");
  });
});

// followups — begin
describe("auth callbacks declared in the plugin options", () => {
  afterEach(() => setIncomingUrlSource(undefined));

  it("a cold start at a callback left by a killed sign-in opens the initial route, not the callback", async () => {
    registerAuthCallbacks(["myapp://declared/callback"]);
    setIncomingUrlSource({
      takeInitialUrl: () => ({ url: "myapp://declared/callback?code=stale", source: "link" }),
      subscribe: () => () => {},
    });
    const root = createRootRoute();
    const home = createRoute({ getParentRoute: () => root, path: "/" });
    const callback = createRoute({ getParentRoute: () => root, path: "declared/callback" });
    const router = createRouter({
      routeTree: root.addChildren([home, callback]),
      initialHref: "/",
      linking: { prefixes: ["myapp://"] },
    } as never);
    await router.launched;
    await settle();
    expect(router.state.location.pathname).toBe("/");
    expect(await router.openUrl("myapp://declared/callback?code=late")).toBe(false);
    expect(router.state.location.pathname).toBe("/");
  });
});
// followups — end

describe("secureStore protection changes", () => {
  it("moves a value behind biometrics and deletes the unprotected copy", async () => {
    const mock = mockBiometrics();
    try {
      await secureStore.set("refresh", "r-1");
      await secureStore.set("refresh", "r-2", { requireBiometric: true });
      expect(mock.secureItems.has("refresh")).toBe(false);
      expect(await secureStore.get("refresh")).toBeUndefined();
      expect(await secureStore.get("refresh", { prompt: "Unlock" })).toBe("r-2");
      // After a new enrollment the protected copy is gone, and no older copy comes back.
      mock.changeEnrollment();
      expect(await secureStore.get("refresh")).toBeUndefined();
      expect(await secureStore.get("refresh", { prompt: "Unlock" })).toBeUndefined();
    } finally {
      mock.restore();
    }
  });

  it("drops the protected copy when the value is stored without biometrics again", async () => {
    const mock = mockBiometrics();
    try {
      await secureStore.set("refresh", "r-1", { requireBiometric: true });
      await secureStore.set("refresh", "r-2");
      expect(mock.items.has("refresh")).toBe(false);
      expect(await secureStore.get("refresh", { prompt: "Unlock" })).toBeUndefined();
      expect(await secureStore.get("refresh")).toBe("r-2");
      await secureStore.set("refresh", "r-3", { requireBiometric: true });
      await secureStore.delete("refresh");
      expect(mock.items.has("refresh")).toBe(false);
      expect(mock.secureItems.has("refresh")).toBe(false);
    } finally {
      mock.restore();
    }
  });

  it("keeps the stored value when writing the new one fails", async () => {
    const mock = mockBiometrics();
    try {
      await secureStore.set("refresh", "r-1", { requireBiometric: true });
      setSecureItemsBackend({
        get: async () => undefined,
        set: async () => {
          throw new Error("crash mid-write");
        },
        delete: async () => undefined,
      });
      await expect(secureStore.set("refresh", "r-2")).rejects.toThrow("crash mid-write");
      expect(await secureStore.get("refresh", { prompt: "Unlock" })).toBe("r-1");
    } finally {
      mock.restore();
    }
  });
});
