import { describe, expect, it } from "vite-plus/test";
import { resizeModeFor } from "../src/contentFit";

describe("resizeModeFor", () => {
  it("maps each contentFit to Nitro UI's resize mode", () => {
    expect(resizeModeFor("cover")).toBe("cover");
    expect(resizeModeFor("contain")).toBe("contain");
    expect(resizeModeFor("fill")).toBe("stretch");
    expect(resizeModeFor("none")).toBe("center");
  });

  it("scales down only images larger than the view", () => {
    const view = { width: 100, height: 100 };
    expect(resizeModeFor("scale-down", { width: 50, height: 50 }, view)).toBe("center");
    expect(resizeModeFor("scale-down", { width: 200, height: 200 }, view)).toBe("contain");
    expect(resizeModeFor("scale-down", { width: 80, height: 300 }, view)).toBe("contain");
  });

  it("scales down like contain until both sizes are known", () => {
    expect(resizeModeFor("scale-down")).toBe("contain");
    expect(resizeModeFor("scale-down", { width: 10, height: 10 })).toBe("contain");
    expect(resizeModeFor("scale-down", { width: 0, height: 0 }, { width: 100, height: 100 })).toBe("contain");
  });

  it("rejects an unknown contentFit", () => {
    expect(() => resizeModeFor("stretch" as never)).toThrow(RangeError);
  });
});
