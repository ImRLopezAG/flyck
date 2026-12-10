import { describe, expect, it } from "vite-plus/test";
import type { BiometricsBackend } from "../biometrics";
import { createBiometricLock } from "./createLock";

function failingBackend() {
  const shield = { enabled: false };
  const backend = {
    status: () => ({ available: true, enrolled: true, type: "faceId" }),
    authenticate: async () => "success",
    setProtected: async () => {
      throw new Error("keychain write failed");
    },
    getProtected: async () => ({ outcome: "missing" }),
    deleteProtected: async () => {},
    setPrivacyShield: (enabled: boolean) => {
      shield.enabled = enabled;
    },
    releasePrivacyShield: () => {},
    showLockCover: () => {},
    hideLockCover: () => {},
  } as unknown as BiometricsBackend;
  return { backend, shield };
}

describe("privacy shield when the protected write fails", () => {
  const lockWith = (backend: BiometricsBackend) =>
    createBiometricLock(
      { enabled: () => true },
      { backend: () => backend, onInvalidated: async () => {}, hasSession: () => true },
    );

  it("signing in keeps the shield on and surfaces the error", async () => {
    const { backend, shield } = failingBackend();
    await expect(lockWith(backend).signedIn()).rejects.toThrow("keychain write failed");
    expect(shield.enabled).toBe(true);
  });

  it("turning the lock on keeps the shield on and surfaces the error", async () => {
    const { backend, shield } = failingBackend();
    await expect(lockWith(backend).refresh()).rejects.toThrow("keychain write failed");
    expect(shield.enabled).toBe(true);
  });
});

describe("a lock turned on after every face or finger was removed", () => {
  it("ends the session as an enrollment change, as an unreadable item does", async () => {
    let invalidated = 0;
    const backend = {
      status: () => ({ available: true, enrolled: false, type: "none" }),
      authenticate: async () => "unavailable",
      getProtected: async () => ({ outcome: "missing" }),
      setProtected: async () => {},
      deleteProtected: async () => {},
      setPrivacyShield: () => {},
      releasePrivacyShield: () => {},
      showLockCover: () => {},
      hideLockCover: () => {},
    } as unknown as BiometricsBackend;
    const lock = createBiometricLock(
      { enabled: () => true },
      { backend: () => backend, onInvalidated: async () => void (invalidated += 1), hasSession: () => true },
    );
    lock.lock();
    expect(await lock.unlock()).toBe("invalidated");
    expect(invalidated).toBe(1);
  });
});

describe("a clock set back while in the background", () => {
  it("locks on the return instead of never locking again", async () => {
    let time = 1_000_000;
    const backend = {
      status: () => ({ available: true, enrolled: true, type: "faceId" }),
      getProtected: async () => ({ outcome: "cancel" }),
      setPrivacyShield: () => {},
      releasePrivacyShield: () => {},
      hideLockCover: () => {},
    } as unknown as BiometricsBackend;
    const lock = createBiometricLock(
      { enabled: () => true, lockAfter: 60_000 },
      { backend: () => backend, now: () => time, onInvalidated: async () => {}, hasSession: () => true },
    );
    lock.appState("background");
    time -= 3_600_000;
    lock.appState("active");
    expect(lock.status()).toBe("locked");
  });
});
