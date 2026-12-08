import { describe, expect, it } from "vite-plus/test";
import { takeSourceMarker } from "./linking";

describe("takeSourceMarker", () => {
  it("strips a malformed marker instead of throwing", () => {
    expect(takeSourceMarker("myapp://x?a=1&flyck-source=%")).toEqual({ url: "myapp://x?a=1" });
  });
});
