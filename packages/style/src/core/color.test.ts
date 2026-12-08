import { expect, test } from "vite-plus/test";
import { parseColor } from "./color";

test("words an object inherits are not colour names", () => {
  expect(parseColor("constructor")).toBeNull();
  expect(parseColor("__proto__")).toBeNull();
});

test("a hue in gradians is 400 to the turn, not radians", () => {
  expect(parseColor("hsl(100grad 100% 50%)")).toBe(parseColor("hsl(90deg 100% 50%)"));
});
