import { describe, expect, it } from "vite-plus/test";
import { parseSplash } from "./splash";

describe("parseSplash", () => {
  it("rejects an intro without maxDurationMs, naming the field", () => {
    expect(() => parseSplash({ intro: { image: "intro.png" } })).toThrow("splash.intro.maxDurationMs");
  });

  it("rejects an intro with neither a video nor an image", () => {
    expect(() => parseSplash({ intro: { maxDurationMs: 2000 } })).toThrow("splash.intro needs a video or an image");
  });

  it("rejects a background color that is not #rrggbb, naming the field", () => {
    expect(() => parseSplash({ dark: { backgroundColor: "black" } })).toThrow("splash.dark.backgroundColor");
  });

  it("rejects a splash that is not an object", () => {
    expect(() => parseSplash("splash.png")).toThrow('"splash" must be an object');
  });

  it("accepts a valid splash unchanged", () => {
    const splash = { backgroundColor: "#1a2b3c", intro: { video: "intro.mp4", until: "ended", maxDurationMs: 4000 } };
    expect(parseSplash(splash)).toEqual(splash);
  });
});
