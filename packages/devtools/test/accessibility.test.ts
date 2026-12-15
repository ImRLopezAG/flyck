import { expect, it } from "vite-plus/test";
import { auditRows, pickEvidence } from "../src/plugin/panel/accessibilityRows";

it("distinguishes missing coverage from an empty audit", () => {
  expect(auditRows({ windowId: "a" }).flat()).toContain("Audit unavailable");
  expect(auditRows({ windowId: "b", a11y: [] }).flat()).toContain("No issues reported");
});

it("preserves partial declarations and gives fixes for both findings", () => {
  const rows = auditRows({
    windowId: "a",
    a11y: [
      { kind: "IconButton", id: "b", issue: "missing-label" },
      { kind: "IconButton", id: "b", issue: "small-target", height: 32 },
    ],
  });
  expect(rows[0]?.join(" ")).toContain("nonblank title");
  expect(rows[1]?.join(" ")).toMatch(/declared \? × 32.*44 pt.*48 dp/);
});

const native = {
  nativeClass: "Field",
  frame: { x: 1, y: 2, width: 120, height: 40 },
  attached: true,
  hidden: false,
  alpha: 1,
  accessibility: { secure: true, element: true, label: "SECRET", hint: "SECRET", role: "text" },
};
const result = { at: 1, point: { x: 4, y: 5 }, hit: native };

it("withholds text on both views while showing measured evidence", () => {
  const lines = pickEvidence({
    active: false,
    result: { ...result, target: { id: "a", component: "Input", className: "SECRET", native } },
  });
  expect(lines.join(" ")).not.toContain("SECRET");
  expect(lines.filter((line) => line.includes("measured 120 × 40") && line.includes("text withheld"))).toHaveLength(2);
});

it("uses unstyled native evidence and avoids stale results while picking", () => {
  const hit = { ...native, accessibility: { secure: false, element: true, label: " ", role: "button" } };
  expect(pickEvidence({ active: false, result: { ...result, hit } }).join(" ")).toContain("VoiceOver");
  expect(pickEvidence({ active: true, result }).join(" ")).not.toContain("measured");
  expect(pickEvidence(undefined).join(" ")).toContain("Pick a view");
  expect(pickEvidence({ active: false, unavailable: "Rebuild the app" })).toEqual(["Rebuild the app"]);
});
