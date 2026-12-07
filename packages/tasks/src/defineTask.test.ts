import { describe, expect, test } from "vite-plus/test";
import { defineTask, intervalSeconds } from "./defineTask";

describe("defineTask", () => {
  test("reads `every` as seconds or a duration with a unit", () => {
    expect(intervalSeconds(900)).toBe(900);
    expect(intervalSeconds("30s")).toBe(30);
    expect(intervalSeconds("15m")).toBe(900);
    expect(intervalSeconds("2h")).toBe(7200);
    expect(intervalSeconds("1d")).toBe(86400);
  });

  test("rejects an interval that is not a positive duration", () => {
    expect(() => intervalSeconds(0)).toThrow(/positive/);
    expect(() => intervalSeconds("soon" as never)).toThrow(/duration/);
  });

  test("rejects an unknown network value", () => {
    expect(() => defineTask({ schedule: { every: "1h", network: "wifi" as never }, run: () => {} })).toThrow(/network/);
  });
});
