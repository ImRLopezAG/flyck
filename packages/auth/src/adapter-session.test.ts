import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { sessionAdapter } from "./adapter-session";
import { biometricsBackend, setBiometricsBackend } from "./biometrics";
import { mockBiometrics, type MockBiometrics } from "./mockBiometrics";
import { setSecureItemsBackend } from "./native";

let mock: MockBiometrics | undefined;
afterEach(() => {
  mock?.restore();
  mock = undefined;
});

const expired = { user: { id: "ada" }, expiresAt: 1 };

it("an offline cold start keeps the stored session instead of signing out", async () => {
  mock = mockBiometrics();
  let offline = false;
  const make = () =>
    sessionAdapter({
      storageKey: "offline",
      login: async () => ({ session: expired, accessToken: "a", refreshToken: "r" }),
      refresh: async () => {
        if (offline) throw new Error("Auth request failed.");
        return null;
      },
      logout: async () => {},
    });
  await make().signIn();
  offline = true;
  expect(await make().getSession()).toEqual(expired);
  expect([...mock.secureItems.values()].join(" ")).toContain('"refreshToken":"r"');
  offline = false;
  expect(await make().getSession()).toBeNull();
});

it("a failed remote logout still signs out locally without rejecting", async () => {
  mock = mockBiometrics();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const adapter = sessionAdapter({
    storageKey: "logout",
    login: async () => ({ session: { user: { id: "ada" }, expiresAt: Date.now() + 3_600_000 }, accessToken: "a" }),
    refresh: async () => null,
    logout: async () => {
      throw new Error("Auth request failed.");
    },
  });
  await adapter.signIn();
  await expect(adapter.signOut()).resolves.toBeUndefined();
  expect(await adapter.getSession()).toBeNull();
  warn.mockRestore();
});

/**
 * Pauses the continuation of a chosen native call, the way a slow Keychain or Keystore call
 * returns late, so a test decides what runs in between. The stored values are the mock's own.
 */
function slowNative(mock: MockBiometrics) {
  const items = mock.secureItems as Map<string, string>;
  const gates: { op: string; key: string; reached: () => void; released: Promise<void> }[] = [];
  const pause = (op: string, key: string) => {
    let reached!: () => void;
    let release!: () => void;
    const reachedPromise = new Promise<void>((resolve) => (reached = resolve));
    const released = new Promise<void>((resolve) => (release = resolve));
    gates.push({ op, key, reached, released });
    return { reached: reachedPromise, release };
  };
  const wait = async (op: string, key: string) => {
    const index = gates.findIndex((gate) => gate.op === op && gate.key === key);
    if (index < 0) return;
    const [gate] = gates.splice(index, 1);
    gate!.reached();
    await gate!.released;
  };
  setSecureItemsBackend({
    get: async (key) => {
      const value = items.get(key);
      await wait("get", key);
      return value;
    },
    set: async (key, value) => {
      await wait("set", key);
      items.set(key, value);
    },
    delete: async (key) => {
      await wait("delete", key);
      items.delete(key);
    },
  });
  const backend = biometricsBackend();
  setBiometricsBackend({
    ...backend,
    getProtected: async (key, prompt) => {
      const read = await backend.getProtected(key, prompt);
      await wait("getProtected", key);
      return read;
    },
  });
  const stored = () => [...mock.secureItems.values(), ...mock.items.values()].join(" ");
  return { pause, stored };
}

const tick = (ms = 0) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const far = () => Date.now() + 3_600_000;

describe("signing out while credentials are unlocked, moved or refreshed", () => {
  const tokens = (options: { key?: string; expiresIn?: number } = {}) => {
    let rotation = 0;
    return sessionAdapter<{ id: string }>({
      storageKey: options.key ?? "race",
      login: async () => ({
        session: { user: { id: "ada" }, expiresAt: Date.now() + (options.expiresIn ?? 3_600_000) },
        accessToken: "access-0",
        refreshToken: "refresh-0",
      }),
      refresh: async (stored) => {
        rotation += 1;
        return {
          session: { user: stored.session.user, expiresAt: Date.now() + (options.expiresIn ?? 3_600_000) },
          accessToken: `access-${rotation}`,
          refreshToken: `refresh-${rotation}`,
        };
      },
      logout: async () => {},
    });
  };

  it("an unlock whose read returns after a locked sign-out does not bring the session back", async () => {
    mock = mockBiometrics();
    const native = slowNative(mock);
    const adapter = tokens();
    await adapter.signIn();
    await adapter.credentials!.protect({ allowDeviceCredential: false });
    adapter.credentials!.lock();
    const read = native.pause("getProtected", "race.protected");
    const unlocking = adapter.credentials!.unlock("Unlock");
    await read.reached;
    await adapter.signOut();
    read.release();
    await unlocking;
    expect(await adapter.getToken()).toBeNull();
    expect(await adapter.getSession()).toBeNull();
    expect(native.stored()).toBe("");
  });

  it("an unlock and a refresh that land inside a locked sign-out's wipe leave nothing stored", async () => {
    mock = mockBiometrics();
    const native = slowNative(mock);
    const adapter = tokens({ expiresIn: 10_000 });
    await adapter.signIn();
    await adapter.credentials!.protect({ allowDeviceCredential: false });
    adapter.credentials!.lock();
    const read = native.pause("getProtected", "race.protected");
    const unlocking = adapter.credentials!.unlock("Unlock");
    await read.reached;
    // The wipe has deleted the protected item and is deleting the unprotected copy.
    const wiping = native.pause("delete", "race");
    const signingOut = adapter.signOut();
    await wiping.reached;
    read.release();
    await unlocking;
    const token = adapter.getToken();
    await tick(5);
    wiping.release();
    await signingOut;
    await token;
    expect(native.stored()).toBe("");
    expect(await adapter.getToken()).toBeNull();
  });

  it("turning the lock on while signing out leaves no protected copy and no session", async () => {
    mock = mockBiometrics();
    const native = slowNative(mock);
    const adapter = tokens();
    await adapter.signIn();
    // The move has read the unprotected copy and not yet written it behind biometrics.
    const moving = native.pause("get", "race");
    const protecting = adapter.credentials!.protect({ allowDeviceCredential: false });
    await moving.reached;
    const signingOut = adapter.signOut();
    await tick(5);
    moving.release();
    await protecting;
    await signingOut;
    expect(native.stored()).toBe("");
    expect(await adapter.getSession()).toBeNull();
    expect(await adapter.getToken()).toBeNull();
  });

  it("turning the lock off while signing out leaves no unprotected copy", async () => {
    mock = mockBiometrics();
    const native = slowNative(mock);
    const adapter = tokens();
    await adapter.signIn();
    await adapter.credentials!.protect({ allowDeviceCredential: false });
    // The move out is writing the unprotected copy.
    const moving = native.pause("set", "race");
    const unprotecting = adapter.credentials!.protect(null);
    await moving.reached;
    const signingOut = adapter.signOut();
    await tick(5);
    moving.release();
    await signingOut;
    await unprotecting;
    expect(mock.secureItems.has("race")).toBe(false);
    expect(native.stored()).toBe("");
    expect(await adapter.getToken()).toBeNull();
  });

  it("turning the lock on during a refresh keeps the rotated refresh token", async () => {
    mock = mockBiometrics();
    const native = slowNative(mock);
    const adapter = tokens({ expiresIn: 10_000 });
    await adapter.signIn();
    const moving = native.pause("get", "race");
    const protecting = adapter.credentials!.protect({ allowDeviceCredential: false });
    await moving.reached;
    const token = adapter.getToken();
    await tick(5);
    moving.release();
    await token;
    await protecting;
    expect(native.stored()).toContain("refresh-1");
    expect(native.stored()).not.toContain("refresh-0");
  });

  it("a sign-out right after the app locked under a running request ends without an unlock", async () => {
    mock = mockBiometrics();
    let network: () => void = () => {};
    let slow = false;
    const adapter = sessionAdapter<{ id: string }>({
      storageKey: "hang",
      login: async () => {
        if (slow) await new Promise<void>((resolve) => (network = resolve));
        return { session: { user: { id: "ada" }, expiresAt: far() }, accessToken: "access-0" };
      },
      refresh: async () => null,
      logout: async () => {},
    });
    await adapter.signIn();
    await adapter.credentials!.protect({ allowDeviceCredential: false });
    slow = true;
    const signingIn = adapter.signIn();
    await tick();
    // Deferred: the sign-in's request is still running.
    adapter.credentials!.lock();
    let signedOut = false;
    void adapter.signOut().then(() => (signedOut = true));
    network();
    await signingIn;
    await tick(50);
    expect(signedOut).toBe(true);
    expect([...mock.secureItems.values(), ...mock.items.values()].join(" ")).not.toContain("access-0");
    expect(mock.prompts).toEqual([]);
  });
});
