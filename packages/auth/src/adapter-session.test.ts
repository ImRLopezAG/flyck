import { createAuth } from "./createAuth";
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

  it("an unlock started while a locked sign-out is deleting does not bring the session back", async () => {
    mock = mockBiometrics();
    const native = slowNative(mock);
    const adapter = tokens();
    await adapter.signIn();
    await adapter.credentials!.protect({ allowDeviceCredential: false });
    adapter.credentials!.lock();
    const read = native.pause("getProtected", "race.protected");
    const signingOut = adapter.signOut();
    // The protected item is still there, so this read returns the signed-out tokens.
    const unlocking = adapter.credentials!.unlock("Unlock");
    await read.reached;
    await signingOut;
    read.release();
    await unlocking;
    expect(await adapter.getToken()).toBeNull();
    expect(await adapter.getSession()).toBeNull();
    expect(native.stored()).toBe("");
  });

  it("an unlock read that returns after an unlocked sign-out does not bring the session back", async () => {
    mock = mockBiometrics();
    const native = slowNative(mock);
    const adapter = tokens();
    await adapter.signIn();
    await adapter.credentials!.protect({ allowDeviceCredential: false });
    const read = native.pause("getProtected", "race.protected");
    const signingOut = adapter.signOut();
    // The app locks and asks at once, while the sign-out keeps the vault open.
    adapter.credentials!.lock();
    const unlocking = adapter.credentials!.unlock("Unlock");
    await read.reached;
    await signingOut;
    read.release();
    await unlocking;
    expect(await adapter.getToken()).toBeNull();
    expect(native.stored()).toBe("");
  });

  it("turning the lock on just before a sign-out does not leave the user's session behind", async () => {
    mock = mockBiometrics();
    const native = slowNative(mock);
    const adapter = tokens();
    await adapter.signIn();
    const describing = native.pause("set", "race.session");
    const protecting = adapter.credentials!.protect({ allowDeviceCredential: false });
    await describing.reached;
    const signingOut = adapter.signOut();
    await tick(5);
    describing.release();
    await protecting;
    await signingOut;
    adapter.credentials!.lock();
    expect(await adapter.getSession()).toBeNull();
    expect(native.stored()).toBe("");
  });

  it("turning the lock off while an unlock is still cleaning up keeps the credentials", async () => {
    mock = mockBiometrics();
    const native = slowNative(mock);
    const adapter = tokens();
    await adapter.signIn();
    await adapter.credentials!.protect({ allowDeviceCredential: false });
    adapter.credentials!.lock();
    const cleaning = native.pause("delete", "race");
    const unlocking = adapter.credentials!.unlock("Unlock");
    await cleaning.reached;
    const unprotecting = adapter.credentials!.protect(null);
    await tick(5);
    cleaning.release();
    await unlocking;
    await unprotecting;
    expect(await adapter.getToken()).toBe("access-0");
    expect(mock.items.size).toBe(0);
  });

  it("a sign-in after an enrollment change keeps its tokens when the unlock's cleanup ends late", async () => {
    mock = mockBiometrics();
    const native = slowNative(mock);
    const adapter = tokens();
    await adapter.signIn();
    await adapter.credentials!.protect({ allowDeviceCredential: false });
    adapter.credentials!.lock();
    mock.changeEnrollment();
    const cleaning = native.pause("delete", "race");
    const unlocking = adapter.credentials!.unlock("Unlock");
    await cleaning.reached;
    const signingIn = adapter.signOut().then(() => adapter.signIn());
    await tick(5);
    cleaning.release();
    expect(await unlocking).toBe("invalidated");
    await signingIn;
    expect(await adapter.getToken()).toBe("access-0");
  });

  it("a token request made while the lock is being turned off resolves without an unlock", async () => {
    mock = mockBiometrics();
    const native = slowNative(mock);
    const adapter = tokens();
    await adapter.signIn();
    await adapter.credentials!.protect({ allowDeviceCredential: false });
    const moving = native.pause("set", "race");
    const unprotecting = adapter.credentials!.protect(null);
    await moving.reached;
    adapter.credentials!.lock();
    let token: string | null | undefined;
    void adapter.getToken().then((value) => (token = value));
    await tick(5);
    expect(token).toBeUndefined();
    moving.release();
    await unprotecting;
    await tick(5);
    expect(token).toBe("access-0");
    expect(mock.prompts).toEqual([]);
  });

  it.each(["during the sign-out", "under a request before it"])(
    "a lock asked for %s applies when the sign-out fails",
    async (when) => {
      mock = mockBiometrics();
      const native = slowNative(mock);
      const adapter = tokens({ expiresIn: when === "during the sign-out" ? undefined : 10_000 });
      await adapter.signIn();
      await adapter.credentials!.protect({ allowDeviceCredential: false });
      const backend = biometricsBackend();
      setBiometricsBackend({
        ...backend,
        deleteProtected: async (key) => {
          if (key === "race.protected") throw new Error("keychain delete failed");
          await backend.deleteProtected(key);
        },
      });
      let signingOut: Promise<void>;
      if (when === "during the sign-out") {
        signingOut = adapter.signOut();
        adapter.credentials!.lock();
      } else {
        const saving = native.pause("set", "race.session");
        const token = adapter.getToken();
        await saving.reached;
        adapter.credentials!.lock();
        signingOut = adapter.signOut();
        saving.release();
        await token;
      }
      await expect(signingOut).rejects.toThrow("keychain delete failed");
      expect(adapter.credentials!.locked()).toBe(true);
    },
  );

  it("an unlock during a sign-out that then fails keeps the vault open", async () => {
    mock = mockBiometrics();
    const adapter = tokens();
    await adapter.signIn();
    await adapter.credentials!.protect({ allowDeviceCredential: false });
    const backend = biometricsBackend();
    let fail!: () => void;
    const failing = new Promise<void>((resolve) => (fail = resolve));
    setBiometricsBackend({
      ...backend,
      deleteProtected: async (key) => {
        if (key !== "race.protected") return backend.deleteProtected(key);
        await failing;
        throw new Error("keychain delete failed");
      },
    });
    const signingOut = adapter.signOut();
    adapter.credentials!.lock();
    const unlocking = adapter.credentials!.unlock("Unlock");
    const failed = expect(signingOut).rejects.toThrow("keychain delete failed");
    await tick(5);
    fail();
    await failed;
    expect(await unlocking).toBe("success");
    expect(adapter.credentials!.locked()).toBe(false);
  });

  it("an unlock read held past an unlocked sign-out and a new lock does not bring the session back", async () => {
    mock = mockBiometrics();
    const native = slowNative(mock);
    const adapter = tokens();
    await adapter.signIn();
    await adapter.credentials!.protect({ allowDeviceCredential: false });
    const read = native.pause("getProtected", "race.protected");
    const signingOut = adapter.signOut();
    const unlocking = adapter.credentials!.unlock("Unlock");
    await read.reached;
    await signingOut;
    // The lock drops the emptied credentials, so only the read could fill the vault again.
    adapter.credentials!.lock();
    read.release();
    expect(await unlocking).toBe("cancel");
    expect(adapter.credentials!.locked()).toBe(true);
    expect(await adapter.getSession()).toBeNull();
    expect(native.stored()).toBe("");
  });

  it("an unlock read held past a refresh that ended the session does not bring it back", async () => {
    mock = mockBiometrics();
    const native = slowNative(mock);
    const adapter = sessionAdapter<{ id: string }>({
      storageKey: "race",
      login: async () => ({ session: expired, accessToken: "access-0", refreshToken: "refresh-0" }),
      refresh: async () => null,
      logout: async () => {},
    });
    await adapter.signIn();
    await adapter.credentials!.protect({ allowDeviceCredential: false });
    const read = native.pause("getProtected", "race.protected");
    const unlocking = adapter.credentials!.unlock("Unlock");
    await read.reached;
    expect(await adapter.getToken()).toBeNull();
    adapter.credentials!.lock();
    read.release();
    expect(await unlocking).toBe("cancel");
    expect(adapter.credentials!.locked()).toBe(true);
    expect(native.stored()).toBe("");
  });

  it.each(["unlocked", "locked"])(
    "a lock asked for during a failing %s sign-out applies although the lock setting changes",
    async (state) => {
      mock = mockBiometrics();
      const adapter = tokens();
      await adapter.signIn();
      await adapter.credentials!.protect({ allowDeviceCredential: false });
      if (state === "locked") adapter.credentials!.lock();
      const backend = biometricsBackend();
      setBiometricsBackend({
        ...backend,
        deleteProtected: async (key) => {
          if (key === "race.protected") throw new Error("keychain delete failed");
          await backend.deleteProtected(key);
        },
      });
      const signingOut = adapter.signOut();
      adapter.credentials!.lock();
      // From the lock screen the change waits for the unlock, so only the unlocked case makes it.
      if (state === "unlocked") void adapter.credentials!.protect({ allowDeviceCredential: true });
      await expect(signingOut).rejects.toThrow("keychain delete failed");
      expect(adapter.credentials!.locked()).toBe(true);
    },
  );

  it("a sign-out retried after a failed delete leaves nothing for an unlock to bring back", async () => {
    mock = mockBiometrics();
    const native = slowNative(mock);
    const adapter = tokens();
    await adapter.signIn();
    await adapter.credentials!.protect({ allowDeviceCredential: false });
    const backend = biometricsBackend();
    setBiometricsBackend({
      ...backend,
      deleteProtected: async () => {
        throw new Error("keychain delete failed");
      },
    });
    await expect(adapter.signOut()).rejects.toThrow("keychain delete failed");
    setBiometricsBackend(backend);
    await adapter.signOut();
    expect(native.stored()).toBe("");
    adapter.credentials!.lock();
    expect(await adapter.credentials!.unlock("Unlock")).toBe("missing");
  });
});

describe("changing users and failed sign-outs behind the lock", () => {
  const people = (options: { expired?: boolean } = {}) =>
    sessionAdapter<{ id: string }, string>({
      storageKey: "race",
      login: async (id) => ({
        session: { user: { id }, expiresAt: options.expired ? 1 : far() },
        accessToken: `access-${id}`,
        refreshToken: `refresh-${id}`,
      }),
      refresh: async () => null,
      logout: async () => {},
    });
  const protectedBy = async (id: string, options?: { expired?: boolean }) => {
    const adapter = people(options);
    await adapter.signIn(id);
    await adapter.credentials!.protect({ allowDeviceCredential: false });
    return adapter;
  };
  const failDeletes = () => {
    const backend = biometricsBackend();
    setBiometricsBackend({
      ...backend,
      deleteProtected: async () => {
        throw new Error("keychain delete failed");
      },
    });
    return () => setBiometricsBackend(backend);
  };
  const soon = <T>(value: Promise<T>) => Promise.race([value, tick(50).then(() => "still waiting" as const)]);

  it.each([
    { op: "getProtected", key: "race.protected" },
    { op: "delete", key: "race" },
    { op: "get", key: "race.session" },
  ])("an unlock held at its $op of $key never ends the session of the next user", async ({ op, key }) => {
    mock = mockBiometrics();
    const native = slowNative(mock);
    const adapter = await protectedBy("ada");
    adapter.credentials!.lock();
    const step = native.pause(op, key);
    const unlocking = adapter.credentials!.unlock("Unlock");
    await step.reached;
    const switching = adapter.signOut().then(() => adapter.signIn("bob"));
    await tick(10);
    step.release();
    await unlocking;
    await switching;
    expect(await adapter.getToken()).toBe("access-bob");
    expect((await adapter.getSession())?.user.id).toBe("bob");
    expect(native.stored()).not.toContain("ada");
    adapter.credentials!.lock();
    expect(await adapter.credentials!.unlock("Unlock")).toBe("success");
    expect(await adapter.getToken()).toBe("access-bob");
  });

  it("an unlock while another user's session is being saved leaves that session alone", async () => {
    mock = mockBiometrics();
    const native = slowNative(mock);
    const adapter = await protectedBy("ada");
    // The new tokens are stored; the readable description still names the previous user.
    const describing = native.pause("set", "race.session");
    const signingIn = adapter.signIn("bob");
    await describing.reached;
    adapter.credentials!.lock();
    expect(await adapter.credentials!.unlock("Unlock")).toBe("success");
    describing.release();
    await signingIn;
    expect(await adapter.getToken()).toBe("access-bob");
  });

  it("a stored item of another user is refused before any waiting request can read it", async () => {
    mock = mockBiometrics();
    slowNative(mock);
    const adapter = await protectedBy("ada");
    (mock.secureItems as Map<string, string>).set("race.session", JSON.stringify({ session: { user: { id: "bob" } } }));
    adapter.credentials!.lock();
    const token = adapter.getToken();
    await tick();
    expect(await adapter.credentials!.unlock("Unlock")).toBe("invalidated");
    expect(await token).toBeNull();
    expect(mock.items.size).toBe(0);
    expect(mock.secureItems.size).toBe(0);
  });

  it("signs in after a lock deferred by the refresh that ended the session", async () => {
    mock = mockBiometrics();
    const native = slowNative(mock);
    const adapter = await protectedBy("ada", { expired: true });
    const ending = native.pause("delete", "race.session");
    const token = adapter.getToken();
    await ending.reached;
    adapter.credentials!.lock();
    ending.release();
    expect(await token).toBeNull();
    expect((await soon(adapter.signIn("bob"))) as unknown).toMatchObject({ user: { id: "bob" } });
    expect(native.stored()).toContain("access-bob");
  });

  it("answers a token request at once when a lock follows the end of the session", async () => {
    mock = mockBiometrics();
    const adapter = await protectedBy("ada");
    await adapter.signOut();
    adapter.credentials!.lock();
    expect(await soon(adapter.getToken())).toBeNull();
  });

  it("a rotated refresh token survives an unlock read from before the rotation", async () => {
    mock = mockBiometrics();
    const native = slowNative(mock);
    const used: string[] = [];
    const adapter = sessionAdapter<{ id: string }>({
      storageKey: "race",
      login: async () => ({ session: expired, accessToken: "access-0", refreshToken: "refresh-0" }),
      refresh: async (stored) => {
        used.push(stored.refreshToken!);
        return { session: expired, accessToken: "access", refreshToken: `refresh-${used.length}` };
      },
      logout: async () => {},
    });
    await adapter.signIn();
    await adapter.credentials!.protect({ allowDeviceCredential: false });
    const read = native.pause("getProtected", "race.protected");
    const unlocking = adapter.credentials!.unlock("Unlock");
    await read.reached;
    await adapter.getToken();
    adapter.credentials!.lock();
    read.release();
    expect(await unlocking).toBe("success");
    await adapter.getToken();
    expect(used).toEqual(["refresh-0", "refresh-1"]);
  });

  it("a lock-screen sign-out whose deletes fail stays locked, keeps the session and can be retried", async () => {
    mock = mockBiometrics();
    const native = slowNative(mock);
    const adapter = await protectedBy("ada");
    adapter.credentials!.lock();
    const restore = failDeletes();
    await expect(adapter.signOut()).rejects.toThrow("keychain delete failed");
    expect((await adapter.getSession())?.user.id).toBe("ada");
    const token = adapter.getToken();
    await expect(adapter.signOut()).rejects.toThrow("keychain delete failed");
    expect(adapter.credentials!.locked()).toBe(true);
    // The request made at the lock screen is still held back, rather than told there is no session.
    expect(await soon(token)).toBe("still waiting");
    restore();
    expect(await adapter.credentials!.unlock("Unlock")).toBe("success");
    expect(await token).toBe("access-ada");
    adapter.credentials!.lock();
    await adapter.signOut();
    expect(native.stored()).toBe("");
    expect(await adapter.getSession()).toBeNull();
  });

  it("an unlocked sign-out whose deletes fail keeps the session's credentials", async () => {
    mock = mockBiometrics();
    const native = slowNative(mock);
    const adapter = await protectedBy("ada");
    const restore = failDeletes();
    await expect(adapter.signOut()).rejects.toThrow("keychain delete failed");
    expect(adapter.credentials!.locked()).toBe(false);
    expect(await adapter.getToken()).toBe("access-ada");
    restore();
    await adapter.signOut();
    expect(native.stored()).toBe("");
  });

  it("a signed-out start whose wipe fails can still sign in", async () => {
    mock = mockBiometrics();
    await protectedBy("ada");
    const adapter = people();
    adapter.credentials!.configure({ allowDeviceCredential: false });
    const restore = failDeletes();
    await expect(adapter.credentials!.wipe()).rejects.toThrow("keychain delete failed");
    restore();
    expect((await soon(adapter.signIn("bob"))) as unknown).toMatchObject({ user: { id: "bob" } });
    expect(await adapter.getToken()).toBe("access-bob");
  });
});

describe("session operations in call order", () => {
  const make = (refresh?: () => Promise<void>) =>
    sessionAdapter<{ id: string }, string>({
      storageKey: "ordered",
      login: async (id) => ({
        session: { user: { id }, expiresAt: refresh && id === "old" ? 1 : far() },
        accessToken: id,
      }),
      refresh: async (stored) => {
        await refresh?.();
        return { session: { user: stored.session.user, expiresAt: far() }, accessToken: "rotated" };
      },
      logout: async () => {},
    });
  const protectedOptions = { biometric: { enabled: () => true } };
  const permutations = (ops: string[]): string[][] =>
    ops.length === 0
      ? [[]]
      : ops.flatMap((op) => permutations(ops.filter((other) => other !== op)).map((rest) => [op, ...rest]));
  const cases = [
    ...permutations(["read", "A", "out", "B"]),
    ...permutations(["read", "A", "B"]),
    ["read", "out", "B"],
    ["out", "B"],
    ["A", "out", "B"],
    ["B", "out"],
    ["read", "B"],
    ["read", "B", "read"],
  ];
  for (const mode of ["plain", "protected", "locked", "retry", "starting"]) {
    it.each(
      cases
        .filter((order) => mode !== "retry" || order.includes("out"))
        .map((order) => ({ order, label: order.join(", ") })),
    )(
      mode + " $label",
      async ({ order }) => {
        mock = mockBiometrics();
        const adapter = make();
        const options = mode === "plain" || mode === "starting" ? {} : protectedOptions;
        if (mode === "starting") await make().signIn("old");
        const auth = createAuth(adapter, options);
        if (mode !== "starting") {
          await auth.ready;
          await auth.signIn("old");
        }
        const locked = mode === "locked" || mode === "retry";
        if (locked) auth.lock!.lock();
        if (mode === "retry") {
          const backend = biometricsBackend();
          setBiometricsBackend({
            ...backend,
            deleteProtected: async (key) => {
              if (key === "ordered.protected") {
                setBiometricsBackend(backend);
                throw new Error("locked delete");
              }
              await backend.deleteProtected(key);
            },
          });
        }
        // The retry is called after every operation in this turn. A failed wipe has no queued effect.
        const calls = mode === "retry" ? [...order, "retry"] : order;
        let user: string | null = locked && calls.includes("out") ? null : "old";
        const expected: (string | null)[] = [];
        for (const [index, op] of calls.entries()) {
          if (op === "read") expected.push(calls.slice(index + 1).some((next) => next !== "read") ? null : user);
          else if (op === "retry" || op === "out") {
            if (op === "retry" || mode !== "retry") user = null;
          } else user = op;
        }
        const reads: Promise<string | null>[] = [];
        const operations = order.map((op) => {
          if (op === "read") {
            const read = auth.getToken();
            reads.push(read);
            return read;
          }
          if (op !== "out") return auth.signIn(op);
          const out = auth.signOut();
          return mode === "retry"
            ? expect(out)
                .rejects.toThrow("locked delete")
                .then(() => auth.signOut())
            : out;
        });
        if (locked && !order.includes("out")) await auth.lock!.unlock();
        await Promise.all(operations);
        expect(await Promise.all(reads)).toEqual(expected);
        expect(auth.state().user?.id ?? null).toBe(user);
        expect(await auth.getToken()).toBe(user);
        const stored = [...mock.items.values(), ...mock.secureItems.values()].join();
        if (user === null) expect(stored).toBe("");
        else for (const id of ["old", "A", "B"]) expect(stored.includes('"' + id + '"')).toBe(id === user);
        if (order.includes("out")) expect(mock.prompts).toHaveLength(0);
      },
      800,
    );
  }
  it.each(["in", "out"])(
    "a stalled custom token read never delays sign-%s",
    async (op) => {
      const auth = createAuth({ ...make(), getToken: () => new Promise<string | null>(() => {}) });
      mock = mockBiometrics();
      await auth.ready;
      await auth.signIn("old");
      const pending = auth.getToken();
      await (op === "in" ? auth.signIn("B") : auth.signOut());
      expect(await pending).toBeNull();
    },
    500,
  );
  it.each([true, false])("a deferred lock during direct refresh, switching accounts = %s", async (change) => {
    mock = mockBiometrics();
    let release!: () => void;
    const adapter = make(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const auth = createAuth(adapter, protectedOptions);
    await auth.ready;
    await auth.signIn("old");
    const direct = adapter.getToken();
    await tick();
    auth.lock!.lock();
    const read = auth.getToken();
    if (change) {
      const login = auth.signIn("B");
      await auth.lock!.unlock();
      release();
      await login;
    } else {
      release();
      await direct;
      await auth.lock!.unlock();
    }
    expect(await direct).toBe("rotated");
    expect(await read).toBe(change ? null : "rotated");
  });
  it.each(["in", "out"])("a direct read after sign-%s cannot join an earlier refresh", async (op) => {
    mock = mockBiometrics();
    let release!: () => void;
    const adapter = make(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    await adapter.signIn("old");
    const first = adapter.getToken();
    await tick();
    const mutation = op === "in" ? adapter.signIn("B") : adapter.signOut();
    const second = adapter.getToken();
    release();
    await mutation;
    expect(await first).toBe("rotated");
    expect(await second).toBe(op === "in" ? "B" : null);
  });
  it.each([true, false])(
    "summary deletion failure ends the session and can be retried, locked = %s",
    async (locked) => {
      mock = mockBiometrics();
      const auth = createAuth(make(), protectedOptions);
      await auth.ready;
      await auth.signIn("old");
      if (locked) auth.lock!.lock();
      const items = mock.secureItems as Map<string, string>;
      let fail = true;
      setSecureItemsBackend({
        get: async (key) => items.get(key),
        set: async (key, value) => void items.set(key, value),
        delete: async (key) => {
          if (fail && key === "ordered.session") throw new Error("summary delete");
          items.delete(key);
        },
      });
      await expect(auth.signOut()).rejects.toThrow("summary delete");
      expect(auth.state().status).toBe("signedOut");
      expect(items.has("ordered.session")).toBe(true);
      fail = false;
      await auth.signOut();
      expect(items.size).toBe(0);
    },
  );
  it("a locked sign-out starts wiping during a cold prompt even before ready", async () => {
    mock = mockBiometrics();
    await createAuth(make(), protectedOptions).signIn("old");
    mock.next("cancel");
    const native = slowNative(mock);
    const prompt = native.pause("getProtected", "ordered.protected");
    const auth = createAuth(make(), protectedOptions);
    await prompt.reached;
    const login = auth.signIn("B");
    const out = auth.signOut();
    await tick();
    const wiped = mock.items.size === 0;
    prompt.release();
    await Promise.all([auth.ready, login, out]);
    expect(wiped).toBe(true);
    expect(auth.state().status).toBe("signedOut");
  }, 800);
  it("a cancelled start settles mutations already waiting for ready", async () => {
    mock = mockBiometrics();
    await createAuth(make(), protectedOptions).signIn("old");
    mock.next("cancel");
    const auth = createAuth(make(), protectedOptions);
    const read = auth.getToken();
    await Promise.all([auth.signIn("A"), auth.signOut(), auth.signIn("B"), auth.ready]);
    expect(await read).toBeNull();
    expect(await auth.getToken()).toBe("B");
  }, 800);
  it("a failed early wipe leaves the earlier login waiting for ordinary unlock", async () => {
    mock = mockBiometrics();
    const auth = createAuth(make(), protectedOptions);
    await auth.signIn("old");
    auth.lock!.lock();
    const backend = biometricsBackend();
    setBiometricsBackend({
      ...backend,
      deleteProtected: async () => {
        throw new Error("failed wipe");
      },
    });
    const read = auth.getToken();
    const login = auth.signIn("B");
    expect(await read).toBeNull();
    await expect(auth.signOut()).rejects.toThrow("failed wipe");
    expect(auth.state().user?.id).toBe("old");
    expect(auth.lock!.status()).toBe("locked");
    setBiometricsBackend(backend);
    await auth.lock!.unlock();
    await login;
    expect(await auth.getToken()).toBe("B");
  }, 800);
  it.each([true, false])(
    "a failed summary after credential replacement cannot serve the next user's token, protected = %s",
    async (enabled) => {
      mock = mockBiometrics();
      const auth = createAuth(make(), { biometric: { enabled: () => enabled } });
      await auth.signIn("old");
      const items = mock.secureItems as Map<string, string>;
      let failed = false;
      const check = (key: string) => {
        if (!failed && key === "ordered.session") {
          failed = true;
          throw new Error("summary failed");
        }
      };
      setSecureItemsBackend({
        get: async (key) => items.get(key),
        set: async (key, value) => {
          check(key);
          items.set(key, value);
        },
        delete: async (key) => {
          check(key);
          items.delete(key);
        },
      });
      await expect(auth.signIn("B")).rejects.toThrow("summary failed");
      expect(await auth.getToken()).toBeNull();
      expect(auth.state().status).toBe("signedOut");
      expect(mock.items.size + items.size).toBe(0);
    },
  );
  it("a failed protected credential write leaves the previous token usable", async () => {
    mock = mockBiometrics();
    const auth = createAuth(make(), protectedOptions);
    await auth.signIn("old");
    setBiometricsBackend({
      ...biometricsBackend(),
      setProtected: async () => {
        throw new Error("store failed");
      },
    });
    await expect(auth.signIn("B")).rejects.toThrow("store failed");
    expect(await auth.getToken()).toBe("old");
    expect(auth.state().user?.id).toBe("old");
  });
  for (const enabled of [true, false]) {
    it.each(["first write", "opposite copy removal"])(
      "sign-in fails during %s, protection = " + enabled,
      async (stage) => {
        mock = mockBiometrics();
        const auth = createAuth(make(), { biometric: { enabled: () => enabled } });
        await auth.signIn("old");
        const items = mock.secureItems as Map<string, string>;
        const backend = biometricsBackend();
        let failed = false;
        const fail = (protectedCopy: boolean, key: string) => {
          if (!failed && protectedCopy === enabled && key === (enabled ? "ordered.protected" : "ordered")) {
            failed = true;
            throw new Error("native failure");
          }
        };
        setSecureItemsBackend({
          get: async (key) => items.get(key),
          set: async (key, value) => {
            if (stage === "first write") fail(false, key);
            items.set(key, value);
          },
          delete: async (key) => {
            if (stage !== "first write") fail(true, key);
            items.delete(key);
          },
        });
        setBiometricsBackend({
          ...backend,
          setProtected: async (key, value, allow) => {
            if (stage === "first write") fail(true, key);
            await backend.setProtected(key, value, allow);
          },
          deleteProtected: async (key) => {
            if (stage !== "first write") fail(false, key);
            await backend.deleteProtected(key);
          },
        });
        await expect(auth.signIn("B")).rejects.toThrow("native failure");
        expect(await auth.getToken()).toBe(stage === "first write" ? "old" : null);
        expect(auth.state().status).toBe(stage === "first write" ? "signedIn" : "signedOut");
        if (stage !== "first write") expect(mock.items.size + items.size).toBe(0);
      },
    );
  }
  it("a cold start with only the summary starts signed out", async () => {
    mock = mockBiometrics();
    const first = createAuth(make(), protectedOptions);
    await first.signIn("old");
    (mock.items as Map<string, string>).clear();
    const auth = createAuth(make(), protectedOptions);
    await auth.ready;
    expect(auth.state().status).toBe("signedOut");
  });
});
