import { describe, expect, it, render, waitFor } from "nitro-ui-harness";
import { Lab, syncStatus } from "./fixtures/LabApp";
import { navigate, playerRouter, router, tree } from "./fixtures/lab";

// Router-driven sync cases: after each step the router location, the outlet tree and the
// native navigation state must agree. Gestures (swipe-back, tab taps) run on the simulator.

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function expectSynced(at: string) {
  await waitFor(() => expect(syncStatus()).toMatch(new RegExp(`^SYNC OK \\| at ${at} \\|`)), { timeout: 3000 });
}

describe("sync", () => {
  it("keeps router, outlet tree and native stacks in agreement", async () => {
    await render(<Lab />);
    await expectSynced("/s/demo/a");

    navigate("/s/demo/a/1");
    await expectSynced("/s/demo/a/1");

    router.history.back();
    await expectSynced("/s/demo/a");

    // A never-visited tab: jump first, then push once its stack mounts.
    navigate("/s/demo/b/7");
    await expectSynced("/s/demo/b/7");
    expect(tree.snapshot().outlets.b!.map((entry) => entry.href)).toEqual(["/s/demo/b", "/s/demo/b/7"]);

    // Back to tab A, then three rapid pushes.
    navigate("/s/demo/a");
    await expectSynced("/s/demo/a");
    for (const id of [1, 2, 3]) {
      navigate(`/s/demo/a/${id}`);
      await pause(60);
    }
    await expectSynced("/s/demo/a/3");
    await pause(1500);
    await expectSynced("/s/demo/a/3");

    // A redirect replaces the pending entry, so its screen never shows.
    navigate("/s/demo/a/locked");
    await expectSynced("/s/demo/a/9");
    expect(tree.snapshot().outlets.a!.some((entry) => entry.href.endsWith("/locked"))).toBe(false);

    // The slot follows the parent's space, and its own navigation leaves the main location alone.
    navigate("/s/other/a");
    await expectSynced("/s/other/a");
    await waitFor(() => expect(playerRouter.state.resolvedLocation?.href).toBe("/s/other/player"));
    await playerRouter.navigate({ to: "/s/other/player/queue" } as never);
    await expectSynced("/s/other/a");
  }, 30000);
});
