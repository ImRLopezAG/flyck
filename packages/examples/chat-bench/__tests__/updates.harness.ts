import { afterAll, beforeEach, describe, expect, it } from "nitro-ui-harness";
import {
  __testing,
  checkForUpdate,
  clearUpdates,
  currentUpdate,
  fetchUpdate,
  markHealthy,
  runtimeVersion,
} from "@flyck/updates";

// Over-the-air updates against scripts/updates-server.ts on 127.0.0.1:8123. The native module
// fetches and verifies; `simulateLaunch` runs the exact choice a cold launch or `reload()` makes,
// so the tests prove download → the next launch runs it → rollback without restarting the app.

const url = (kind: string, tag: string) => `http://127.0.0.1:8123/${kind}/${tag}/{runtimeVersion}/device/manifest.json`;
const run = Date.now().toString(36);

describe("updates", () => {
  beforeEach(() => clearUpdates());
  afterAll(() => clearUpdates());

  it("starts on the embedded bundle and requires signed updates", () => {
    expect(runtimeVersion()).toBeTruthy();
    const current = currentUpdate();
    expect(current.isEmbedded).toBe(true);
    expect(__testing.simulateLaunch().updateId).toBeUndefined();
  });

  it("finds nothing where nothing was published", async () => {
    await expect(checkForUpdate({ url: url("none", run) })).resolves.toEqual({
      isAvailable: false,
      reason: "noUpdate",
    });
  });

  it("rejects a manifest signed with another key, and an unsigned one", async () => {
    await expect(fetchUpdate({ url: url("badsig", run) })).rejects.toThrow(/signature/);
    await expect(fetchUpdate({ url: url("unsigned", run) })).rejects.toThrow(/signed|signature/);
    expect(__testing.simulateLaunch().updateId).toBeUndefined();
  });

  it("rejects a bundle whose SHA-256 differs from the signed manifest", async () => {
    await expect(fetchUpdate({ url: url("tampered", run) })).rejects.toThrow(/SHA-256/);
    expect(currentUpdate().pendingUpdateId).toBeUndefined();
  });

  it("skips an update for another runtime version", async () => {
    const result = await checkForUpdate({ url: url("runtime", run) });
    expect(result.isAvailable).toBe(false);
    expect(result.isAvailable ? undefined : result.reason).toBe("runtimeMismatch");
  });

  it("downloads, launches, and rolls back an update that never marks itself healthy", async () => {
    const check = await checkForUpdate({ url: url("good", `crash-${run}`) });
    expect(check.isAvailable).toBe(true);
    const fetched = await fetchUpdate({ url: url("good", `crash-${run}`) });
    if (!fetched.isNew) throw new Error(`expected a new update, got ${fetched.reason}`);
    expect(fetched.manifest.extra).toEqual({ flyck: { tag: `crash-${run}` } });
    expect(currentUpdate().pendingUpdateId).toBe(fetched.manifest.id);

    // The next launch (or reload) runs the verified download.
    const launch = __testing.simulateLaunch();
    expect(launch.updateId).toBe(fetched.manifest.id);
    expect(launch.path).toMatch(/bundle\.hbc$/);
    expect(launch.rolledBackFrom).toBeUndefined();

    // It "crashes" before markHealthy: the launch after rolls back to the embedded bundle.
    const after = __testing.simulateLaunch();
    expect(after.rolledBackFrom).toBe(fetched.manifest.id);
    expect(after.updateId).toBeUndefined();

    // …and never takes the same update again.
    const again = await checkForUpdate({ url: url("good", `crash-${run}`) });
    expect(again.isAvailable ? undefined : again.reason).toBe("failedBefore");
  });

  it("keeps an update that marked itself healthy, and rolls back to it", async () => {
    const first = await fetchUpdate({ url: url("good", `healthy-${run}`) });
    if (!first.isNew) throw new Error(first.reason);
    expect(__testing.simulateLaunch().updateId).toBe(first.manifest.id);
    markHealthy();
    expect(__testing.simulateLaunch().updateId).toBe(first.manifest.id);

    // A newer update over the Expo Updates multipart protocol, which then crashes.
    const second = await fetchUpdate({ url: url("expo", `next-${run}`) });
    if (!second.isNew) throw new Error(second.reason);
    expect(__testing.simulateLaunch().updateId).toBe(second.manifest.id);
    const rolled = __testing.simulateLaunch();
    expect(rolled.rolledBackFrom).toBe(second.manifest.id);
    expect(rolled.updateId).toBe(first.manifest.id);
  });
});
