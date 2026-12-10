import { expect, test } from "vite-plus/test";
import { parseColor } from "./color";

test("words an object inherits are not colour names", () => {
  expect(parseColor("constructor")).toBeNull();
  expect(parseColor("__proto__")).toBeNull();
});

test("a hue in gradians is 400 to the turn, not radians", () => {
  expect(parseColor("hsl(100grad 100% 50%)")).toBe(parseColor("hsl(90deg 100% 50%)"));
});

test("color-mix() weights follow CSS Color 5", () => {
  expect(parseColor("color-mix(in srgb, red 0%, blue 0%)")).toBeNull();
  expect(parseColor("color-mix(in srgb, red -10%, blue)")).toBeNull();
  expect(parseColor("color-mix(in srgb, red, blue 120%)")).toBeNull();
  expect(parseColor("color-mix(in srgb, red 0%, blue)")).toBe(0x0000ffff);
  // A sum under 100% scales alpha; over 100% is scaled down.
  expect(parseColor("color-mix(in srgb, red 25%, red 25%)")).toBe(0xff000080);
  expect(parseColor("color-mix(in srgb, red 100%, blue 100%)")).toBe(parseColor("color-mix(in srgb, red, blue)"));
});
