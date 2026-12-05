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
