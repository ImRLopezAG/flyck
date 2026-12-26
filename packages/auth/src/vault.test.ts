import { afterEach, expect, it } from "vite-plus/test";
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
