/// <reference types="bun" />
import { describe, expect, it } from "bun:test";
import { AppLockRollbackError, changeAppLock, type AppLockPorts } from "../src/appLock";

function ports(overrides: Partial<AppLockPorts> = {}) {
  const calls: string[] = [];
  const state = { enabled: false };
  const value: AppLockPorts = {
    state,
    persist: async (enabled) => void calls.push(`persist:${enabled}`),
    refresh: async () => void calls.push(`refresh:${state.enabled}`),
    ...overrides,
  };
  return { ports: value, calls, state };
}

describe("changeAppLock", () => {
  it("persists, then refreshes the runtime", async () => {
    const { ports: p, calls, state } = ports();
    await changeAppLock(true, p);
    expect(calls).toEqual(["persist:true", "refresh:true"]);
    expect(state.enabled).toBe(true);
  });

  it("rolls back and rethrows the original error when enabling fails after the shield is up", async () => {
    const failure = new Error("no biometric");
    let first = true;
    const {
      ports: p,
      calls,
      state,
    } = ports({
      refresh: async () => {
        calls.push(`refresh:${state.enabled}`);
        if (first) {
          first = false;
          throw failure;
        }
      },
    });
    await expect(changeAppLock(true, p)).rejects.toBe(failure);
    expect(calls).toEqual(["persist:true", "refresh:true", "persist:false", "refresh:false"]);
    expect(state.enabled).toBe(false);
  });

  it("still restores the runtime when the rollback's persistence write rejects, and reports it", async () => {
    const failure = new Error("no biometric");
    let persists = 0;
    let refreshes = 0;
    const {
      ports: p,
      calls,
      state,
    } = ports({
      persist: async (enabled) => {
        calls.push(`persist:${enabled}`);
        if (++persists === 2) throw new Error("keychain unavailable");
      },
      refresh: async () => {
        calls.push(`refresh:${state.enabled}`);
        if (++refreshes === 1) throw failure;
      },
    });
    const error = await changeAppLock(true, p).catch((reason: unknown) => reason);
    expect(calls).toEqual(["persist:true", "refresh:true", "persist:false", "refresh:false"]);
    expect(error).toBeInstanceOf(AppLockRollbackError);
    expect((error as AppLockRollbackError).enabled).toBe(false);
    expect((error as AppLockRollbackError).causes).toContain(failure);
  });

  it("reports a failed restoring refresh instead of swallowing it", async () => {
    const stuck = new Error("native shield stuck");
    const { ports: p, state } = ports({
      refresh: async () => {
        throw state.enabled ? new Error("no biometric") : stuck;
      },
    });
    const error = await changeAppLock(true, p).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(AppLockRollbackError);
    expect((error as AppLockRollbackError).causes).toContain(stuck);
    expect(state.enabled).toBe(false);
  });
});
