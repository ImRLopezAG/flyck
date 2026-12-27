import { afterEach, describe, expect, it } from "vite-plus/test";
import { biometricsBackend, setBiometricsBackend } from "./biometrics";
import { mockBiometrics, type MockBiometrics } from "./mockBiometrics";
import { setSecureItemsBackend } from "./native";
import { createCredentialVault } from "./vault";

let mock: MockBiometrics | undefined;
afterEach(() => {
  mock?.restore();
  mock = undefined;
});

it("an unlock during a hold keeps the vault open after the hold ends", async () => {
  mock = mockBiometrics();
  const vault = createCredentialVault("vault.test", ["token"]);
  await vault.protect({ allowDeviceCredential: false });
  await vault.set("token", "a");
  let release!: () => void;
  const held = vault.hold(() => new Promise<void>((resolve) => (release = resolve)));
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  vault.lock();
  expect(vault.locked()).toBe(false);
  expect(await vault.unlock("Unlock")).toBe("success");
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  release();
  await held;
  expect(vault.locked()).toBe(false);
  expect(await vault.get("token")).toBe("a");
});

it("a read waiting for an unlock returns the stored value once protection is removed", async () => {
  mock = mockBiometrics();
  const items = mock.secureItems as Map<string, string>;
  const vault = createCredentialVault("vault.test", ["token"]);
  await vault.protect({ allowDeviceCredential: false });
  await vault.set("token", "a");
  let write!: () => void;
  const written = new Promise<void>((resolve) => (write = resolve));
  let reached!: () => void;
  const writing = new Promise<void>((resolve) => (reached = resolve));
  setSecureItemsBackend({
    get: async (key) => items.get(key),
    set: async (key, value) => {
      reached();
      await written;
      items.set(key, value);
    },
    delete: async (key) => void items.delete(key),
  });
  const unprotecting = vault.protect(null);
  await writing;
  vault.lock();
  const value = vault.get("token");
  write();
  await unprotecting;
  const late = new Promise<string>((resolve) => setTimeout(() => resolve("still waiting"), 50));
  expect(await Promise.race([value, late])).toBe("a");
});

/** Holds back the result of the next protected read until `release`. */
function slowRead() {
  const backend = biometricsBackend();
  let release!: () => void;
  const released = new Promise<void>((resolve) => (release = resolve));
  setBiometricsBackend({
    ...backend,
    getProtected: async (key, prompt) => {
      const read = await backend.getProtected(key, prompt);
      await released;
      return read;
    },
  });
  return release;
}

it.each([
  { prompt: "success", outcome: "success", locked: false },
  { prompt: "cancel", outcome: "cancel", locked: true },
] as const)(
  "a $prompt prompt that overlaps a delete under a hold decides whether the deferred lock applies",
  async ({ prompt, outcome, locked }) => {
    mock = mockBiometrics();
    const vault = createCredentialVault("vault.test", ["token", "cookie"]);
    await vault.protect({ allowDeviceCredential: false });
    await vault.set("token", "a");
    await vault.set("cookie", "b");
    let end!: () => void;
    const held = vault.hold(() => new Promise<void>((resolve) => (end = resolve)));
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    vault.lock();
    mock.next(prompt);
    const release = slowRead();
    const unlocking = vault.unlock("Unlock");
    await vault.delete("cookie");
    release();
    expect(await unlocking).toBe(outcome);
    end();
    await held;
    expect(vault.locked()).toBe(locked);
  },
);

it("a lock deferred under a hold is dropped when the first protected write completes the unlock", async () => {
  mock = mockBiometrics();
  const vault = createCredentialVault("vault.test", ["token"]);
  await vault.protect({ allowDeviceCredential: false });
  let end!: () => void;
  const held = vault.hold(() => new Promise<void>((resolve) => (end = resolve)));
  await new Promise<void>((resolve) => setTimeout(resolve, 0));
  vault.lock();
  // Nothing is protected yet: the lock authenticates on its own, then protects.
  expect(await vault.unlock("Unlock")).toBe("missing");
  await vault.protect({ allowDeviceCredential: false });
  end();
  await held;
  expect(vault.locked()).toBe(false);
});

const tick = (ms = 5) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const late = () => tick(50).then(() => "still waiting");

/** Counts the writes and deletes that reach the protected item, and fails the deletes while `failing`. */
function watchProtected() {
  const backend = biometricsBackend();
  const calls = { writes: 0, deletes: 0, failing: false };
  setBiometricsBackend({
    ...backend,
    setProtected: async (key, value, allow) => {
      calls.writes += 1;
      await backend.setProtected(key, value, allow);
    },
    deleteProtected: async (key) => {
      if (calls.failing) throw new Error("keychain delete failed");
      calls.deletes += 1;
      await backend.deleteProtected(key);
    },
  });
  return calls;
}

describe("an unlock read that overlaps a write", () => {
  const start = async () => {
    mock = mockBiometrics();
    const vault = createCredentialVault("vault.test", ["token"]);
    await vault.protect({ allowDeviceCredential: false });
    await vault.set("token", "old");
    return vault;
  };

  it("reads again when the vault locked after the write", async () => {
    const vault = await start();
    const release = slowRead();
    const unlocking = vault.unlock("Unlock");
    await vault.set("token", "new");
    vault.lock();
    release();
    expect(await unlocking).toBe("success");
    expect(await vault.get("token")).toBe("new");
  });

  it("reads again when the write is still reaching storage as the read returns", async () => {
    const vault = await start();
    const backend = biometricsBackend();
    let write!: () => void;
    const written = new Promise<void>((resolve) => (write = resolve));
    setBiometricsBackend({
      ...backend,
      setProtected: async (key, value, allow) => {
        await written;
        await backend.setProtected(key, value, allow);
      },
    });
    const setting = vault.set("token", "new");
    await tick();
    vault.lock();
    const unlocking = vault.unlock("Unlock");
    await tick();
    write();
    await setting;
    expect(await unlocking).toBe("success");
    expect(await vault.get("token")).toBe("new");
  });

  it("keeps the newer value without asking again while the vault is still open", async () => {
    const vault = await start();
    const release = slowRead();
    const unlocking = vault.unlock("Unlock");
    await vault.set("token", "new");
    release();
    expect(await unlocking).toBe("success");
    expect(await vault.get("token")).toBe("new");
    expect(mock!.prompts).toHaveLength(1);
  });

  it("a cancelled prompt stays cancelled and does not ask again", async () => {
    const vault = await start();
    mock!.next("cancel");
    const release = slowRead();
    const unlocking = vault.unlock("Unlock");
    await vault.set("token", "new");
    vault.lock();
    release();
    expect(await unlocking).toBe("cancel");
    expect(vault.locked()).toBe(true);
    expect(mock!.prompts).toHaveLength(1);
  });
});

describe("deleting protected credentials", () => {
  it("reaches the protected item once when the same key is deleted twice", async () => {
    mock = mockBiometrics();
    const vault = createCredentialVault("vault.test", ["token", "cookie"]);
    await vault.protect({ allowDeviceCredential: false });
    await vault.set("token", "a");
    await vault.set("cookie", "b");
    const calls = watchProtected();
    await vault.delete("cookie");
    await vault.delete("cookie");
    expect(calls).toMatchObject({ writes: 1, deletes: 0 });
    await vault.delete("token");
    await vault.delete("token");
    expect(calls).toMatchObject({ writes: 1, deletes: 1 });
  });

  it("tries again after a delete that failed, and keeps the credential until one succeeds", async () => {
    mock = mockBiometrics();
    const vault = createCredentialVault("vault.test", ["token"]);
    await vault.protect({ allowDeviceCredential: false });
    await vault.set("token", "a");
    const calls = watchProtected();
    calls.failing = true;
    await expect(vault.delete("token")).rejects.toThrow("keychain delete failed");
    expect(await vault.get("token")).toBe("a");
    calls.failing = false;
    await vault.delete("token");
    expect(await vault.get("token")).toBeUndefined();
    expect(mock.items.size).toBe(0);
  });

  it("deletes what a failed wipe left in storage", async () => {
    mock = mockBiometrics();
    const vault = createCredentialVault("vault.test", ["token"]);
    await vault.protect({ allowDeviceCredential: false });
    await vault.set("token", "a");
    const calls = watchProtected();
    calls.failing = true;
    await expect(vault.wipe()).rejects.toThrow("keychain delete failed");
    calls.failing = false;
    await vault.delete("token");
    expect(mock.items.size).toBe(0);
  });
});

describe("a lock on an empty vault", () => {
  it("locks what is written into the empty vault, however far the write has got", async () => {
    for (let steps = 0; steps < 12; steps += 1) {
      mock?.restore();
      mock = mockBiometrics();
      const vault = createCredentialVault("vault.test", ["token"]);
      await vault.protect({ allowDeviceCredential: false });
      const setting = vault.set("token", "a");
      for (let step = 0; step < steps; step += 1) await Promise.resolve();
      vault.lock();
      await setting;
      vault.lock();
      expect(vault.locked()).toBe(true);
      expect(await Promise.race([vault.hold(async () => "ran"), tick().then(() => "still waiting")])).toBe(
        "still waiting",
      );
      expect(await vault.unlock("Unlock")).toBe("success");
      expect(await vault.get("token")).toBe("a");
    }
  });

  const emptied = async () => {
    mock = mockBiometrics();
    const vault = createCredentialVault("vault.test", ["token"]);
    await vault.protect({ allowDeviceCredential: false });
    await vault.set("token", "a");
    return vault;
  };

  it("holds nothing back after the last credential was deleted", async () => {
    const vault = await emptied();
    await vault.delete("token");
    vault.lock();
    expect(await Promise.race([vault.hold(async () => "ran"), late()])).toBe("ran");
    await vault.set("token", "b");
    expect(await vault.get("token")).toBe("b");
  });

  it("releases what already waits once the delete that empties it ends", async () => {
    const vault = await emptied();
    const backend = biometricsBackend();
    let end!: () => void;
    const ended = new Promise<void>((resolve) => (end = resolve));
    setBiometricsBackend({
      ...backend,
      deleteProtected: async (key) => {
        await ended;
        await backend.deleteProtected(key);
      },
    });
    const deleting = vault.delete("token");
    await tick();
    vault.lock();
    const held = vault.hold(async () => "ran");
    await tick();
    end();
    await deleting;
    expect(await Promise.race([held, late()])).toBe("ran");
  });

  it("still holds everything back while credentials are stored", async () => {
    const vault = await emptied();
    vault.lock();
    expect(await Promise.race([vault.hold(async () => "ran"), late()])).toBe("still waiting");
    await vault.unlock("Unlock");
    expect(await vault.get("token")).toBe("a");
  });
});

describe("an unlock read that overlaps a deletion of the credentials", () => {
  /** Holds the next call of `method` before it reaches the protected item. */
  const holdBefore = (method: "deleteProtected" | "getProtected") => {
    const backend = biometricsBackend();
    let reach!: () => void;
    let release!: () => void;
    const reached = new Promise<void>((resolve) => (reach = resolve));
    const released = new Promise<void>((resolve) => (release = resolve));
    const wait = async () => {
      setBiometricsBackend(backend);
      reach();
      await released;
    };
    setBiometricsBackend({
      ...backend,
      ...(method === "deleteProtected"
        ? {
            deleteProtected: async (key: string) => {
              await wait();
              await backend.deleteProtected(key);
            },
          }
        : {
            getProtected: async (key: string, prompt: string) => {
              const read = await backend.getProtected(key, prompt);
              await wait();
              return read;
            },
          }),
    });
    return { reached, release };
  };
  const protectedVault = async () => {
    mock = mockBiometrics();
    const vault = createCredentialVault("vault.test", ["token"]);
    await vault.protect({ allowDeviceCredential: false });
    await vault.set("token", "ada");
    vault.lock();
    return vault;
  };
  const stranger = { matches: async () => false, forget: async () => {} };

  it.each(["before", "during"])("never reopens another user's credentials when it started %s", async (when) => {
    const vault = await protectedVault();
    let read: ReturnType<typeof holdBefore> | undefined;
    let second: Promise<string> | undefined;
    if (when === "before") {
      read = holdBefore("getProtected");
      second = vault.unlock("Unlock");
      await read.reached;
    }
    const deletion = holdBefore("deleteProtected");
    const first = vault.unlock("Unlock", stranger);
    await deletion.reached;
    if (when === "during") {
      read = holdBefore("getProtected");
      second = vault.unlock("Unlock");
      await read.reached;
    }
    deletion.release();
    expect(await first).toBe("invalidated");
    vault.lock();
    read!.release();
    expect(await second).toBe("cancel");
    expect(await vault.get("token")).toBeUndefined();
  });

  it("opens empty for a sign-in when another user's credentials were deleted but their summary was not", async () => {
    const vault = await protectedVault();
    const forgetful = {
      matches: async () => false,
      forget: async () => {
        throw new Error("summary delete failed");
      },
    };
    await expect(vault.unlock("Unlock", forgetful)).rejects.toThrow("summary delete failed");
    expect(mock!.items.size).toBe(0);
    expect(await Promise.race([vault.set("token", "bob").then(() => "written"), late()])).toBe("written");
    expect(await vault.get("token")).toBe("bob");
  });

  it("asks again when the deletion of another user's credentials failed", async () => {
    const vault = await protectedVault();
    const calls = watchProtected();
    calls.failing = true;
    await expect(vault.unlock("Unlock", stranger)).rejects.toThrow("keychain delete failed");
    expect(vault.locked()).toBe(true);
    calls.failing = false;
    expect(await vault.unlock("Unlock", stranger)).toBe("invalidated");
    expect(mock!.items.size).toBe(0);
  });

  it("never reopens credentials that an enrollment change made unreadable", async () => {
    const vault = await protectedVault();
    const read = holdBefore("getProtected");
    const second = vault.unlock("Unlock");
    await read.reached;
    mock!.changeEnrollment();
    expect(await vault.unlock("Unlock")).toBe("invalidated");
    vault.lock();
    read.release();
    await second;
    expect(await Promise.race([vault.get("token"), late()])).not.toBe("ada");
  });

  it("does not ask again while a write is still reaching storage", async () => {
    const vault = await protectedVault();
    await vault.unlock("Unlock");
    const read = holdBefore("getProtected");
    const unlocking = vault.unlock("Unlock");
    await read.reached;
    const prompts = mock!.prompts.length;
    const backend = biometricsBackend();
    let write!: () => void;
    const written = new Promise<void>((resolve) => (write = resolve));
    setBiometricsBackend({
      ...backend,
      setProtected: async (key, value, allow) => {
        await written;
        await backend.setProtected(key, value, allow);
      },
    });
    const setting = vault.set("token", "new");
    await tick();
    vault.lock();
    read.release();
    await tick();
    expect(mock!.prompts).toHaveLength(prompts);
    write();
    await setting;
    expect(await unlocking).toBe("success");
    expect(await vault.get("token")).toBe("new");
    expect(mock!.prompts).toHaveLength(prompts + 1);
  });
});

it("an older protected item read while the lock is being turned on never replaces the current credentials", async () => {
  mock = mockBiometrics();
  const vault = createCredentialVault("vault.test", ["token"]);
  await vault.set("token", "current");
  const backend = biometricsBackend();
  await backend.setProtected("vault.test", JSON.stringify({ token: "older" }), false);
  let reach!: () => void;
  let write!: () => void;
  const writing = new Promise<void>((resolve) => (reach = resolve));
  const written = new Promise<void>((resolve) => (write = resolve));
  setBiometricsBackend({
    ...backend,
    setProtected: async (key, value, allow) => {
      reach();
      await written;
      await backend.setProtected(key, value, allow);
    },
  });
  const protecting = vault.protect({ allowDeviceCredential: false });
  await writing;
  const release = slowRead();
  const unlocking = vault.unlock("Unlock");
  await tick();
  write();
  await protecting;
  vault.lock();
  release();
  expect(await unlocking).toBe("success");
  expect(await vault.get("token")).toBe("current");
});
