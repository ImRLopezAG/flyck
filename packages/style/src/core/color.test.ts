import { expect, test } from "vite-plus/test";
import { parseColor } from "./color";

test("words an object inherits are not colour names", () => {
  expect(parseColor("constructor")).toBeNull();
  expect(parseColor("__proto__")).toBeNull();
});
