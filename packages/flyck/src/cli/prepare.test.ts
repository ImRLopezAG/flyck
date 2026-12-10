import { describe, expect, it, vi } from "vite-plus/test";
import { parsePrepareArgs, runPrepare } from "./prepare";
import type { DiscoveredModule } from "./discover";

const step = (errors: string[] = []): DiscoveredModule => ({
  name: "@flyck/device",
  module: { prepare: [{ name: "device modules", run: () => ({ lines: ["added: audio"], errors, written: [] }) }] },
});

describe("flyck prepare", () => {
  it("parses its own flags and passes the rest to nitro-ui", () => {
    expect(parsePrepareArgs(["--check", "--verbose"])).toEqual({ check: true, skipNative: false, rest: ["--verbose"] });
  });

  it("runs the package steps, then nitro-ui prepare", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const run = vi.fn(() => 0);
    expect(runPrepare("/app", [step()], parsePrepareArgs(["--verbose"]), run)).toBe(0);
    expect(log).toHaveBeenCalledWith("flyck prepare: @flyck/device: added: audio");
    expect(run).toHaveBeenCalledWith("nitro-ui", ["prepare", "--verbose"]);
    log.mockRestore();
  });

  it("stops before nitro-ui when a step fails, and check mode never runs it", () => {
    const quiet = [vi.spyOn(console, "log"), vi.spyOn(console, "error")].map((spy) => spy.mockImplementation(() => {}));
    const run = vi.fn(() => 0);
    expect(runPrepare("/app", [step(["out of date"])], parsePrepareArgs([]), run)).toBe(1);
    expect(runPrepare("/app", [step()], parsePrepareArgs(["--check"]), run)).toBe(0);
    expect(run).not.toHaveBeenCalled();
    for (const spy of quiet) spy.mockRestore();
  });
});
