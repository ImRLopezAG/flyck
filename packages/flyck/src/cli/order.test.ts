import { expect, it } from "vite-plus/test";
import { orderSteps } from "./order";

it("orders dependencies regardless of discovery order and ignores absent optional steps", () => {
  const steps = [
    { name: "permissions", after: ["notifications"] },
    { name: "biometrics", after: ["locales"] },
    { name: "notifications", after: ["activity"] },
    { name: "locales", after: ["missing"] },
    { name: "activity" },
  ];
  const names = orderSteps(steps).map((step) => step.name);
  for (const step of steps)
    for (const dependency of step.after ?? []) {
      if (names.includes(dependency)) expect(names.indexOf(dependency)).toBeLessThan(names.indexOf(step.name));
    }
});

it("names every step involved in a cycle", () => {
  expect(() =>
    orderSteps([
      { name: "a", after: ["b"] },
      { name: "b", after: ["a"] },
    ]),
  ).toThrow(/a.*b.*a/);
});

it("rejects duplicate names", () => {
  expect(() => orderSteps([{ name: "a" }, { name: "a" }])).toThrow(/Duplicate.*a/);
});
