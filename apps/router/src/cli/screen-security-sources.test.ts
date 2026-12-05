import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";

const root = join(import.meta.dirname, "../..");
const read = (path: string) => readFileSync(join(root, path), "utf8");
const swift = () => read("ios/HybridScreenSecurity.swift");
const kotlin = () => read("android/src/main/java/com/margelo/nitro/nitrorouter/HybridScreenSecurity.kt");

describe("screen security native sources", () => {
  it("on iOS find the secure canvas by its view, not only by sublayer order", () => {
    expect(swift()).toMatch(/Canvas/);
    expect(swift()).toMatch(/subviews/);
  });

  it("on iOS check the window's layer really moved into the secure canvas before counting it secured", () => {
    expect(swift()).toMatch(/window\.layer\.superlayer\s*===\s*canvas/);
  });

  it("on iOS cover a window it could not secure with an opaque view, and report the failure", () => {
    const source = swift();
    expect(source).toMatch(/func secure\(\) -> Bool/);
    expect(source).toMatch(/opaqueCover|addOpaqueCover/);
    expect(source).toMatch(/func setSecure\(blockCapture: Bool, hideSwitcher: Bool\) throws -> Bool/);
  });

  it("on iOS never count a screenshot notification as blocking capture", () => {
    const setSecure = swift().split("func setSecure")[1]!.split("func isRecording")[0]!;
    expect(setSecure).not.toContain("userDidTakeScreenshotNotification");
  });

  it("on Android publish the recording state a new registration reports", () => {
    const register = kotlin().split("private fun register")[1]!.split("private fun unregister")[0]!;
    expect(register).toMatch(/emit\(CaptureEvent\(CaptureKind\.RECORDING/g);
    expect(register.match(/emit\(CaptureEvent\(CaptureKind\.RECORDING/g)!.length).toBeGreaterThanOrEqual(2);
    expect(kotlin()).toMatch(/override fun canDetectRecording\(\)/);
  });
});
