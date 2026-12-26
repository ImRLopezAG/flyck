import { afterEach, expect, it } from "vite-plus/test";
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
