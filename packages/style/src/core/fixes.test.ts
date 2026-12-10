import { describe, expect, test } from "vite-plus/test";
import { compileClassName } from "./compile";
import { StyleSheet } from "./css";
import { mapDeclarations } from "./map";

function sheet(css: string) {
  const result = new StyleSheet({ platform: "ios" });
  result.set("global.css", `@layer utilities {\n${css}\n}`);
  return result;
}

const native = (styles: StyleSheet, className: string) => {
  const compiled = compileClassName(styles, className);
  if (compiled.kind !== "static") throw new Error("expected a static class list");
  return compiled;
};

describe("logical properties", () => {
  test("inline-start and inline-end classes map to left and right, auto margins included", () => {
    const styles = sheet(
      ".ms-auto { margin-inline-start: auto } .me-auto { margin-inline-end: auto } .ps-4 { padding-inline-start: 1rem } .pe-4 { padding-inline-end: 1rem }",
    );
    expect(native(styles, "ms-auto me-auto ps-4 pe-4")).toEqual({
      kind: "static",
      native: { layout: { marginLeft: "auto", marginRight: "auto", paddingLeft: 16, paddingRight: 16 } },
      warnings: [],
    });
  });
});

describe("!important", () => {
  test("an important declaration wins over a later normal one", () => {
    const styles = sheet(".\\!p-4 { padding: 1rem !important } .p-2 { padding: .5rem }");
    expect(native(styles, "p-2 !p-4").native).toEqual({ layout: { padding: 16 } });
  });
});

describe("transition shorthand", () => {
  test("a later shorthand's duration replaces an earlier declaration's, and its delay is not a duration", () => {
    const { native } = mapDeclarations([
      ["transition-duration", "100ms"],
      ["transition", "opacity 300ms ease-in 50ms"],
    ]);
    expect(native.transition).toEqual({ keys: ["opacity"], duration: 0.3, curve: "easeIn" });
  });
});

describe("child selectors", () => {
  test("space-* and divide-* warn instead of vanishing silently", () => {
    const styles = sheet(
      ":where(.space-x-4 > :not(:last-child)) { margin-inline-end: 1rem } :where(.divide-y > :not(:last-child)) { border-bottom-width: 1px }",
    );
    expect(native(styles, "space-x-4").warnings).toEqual([
      expect.objectContaining({ className: "space-x-4", message: expect.stringContaining("use gap-*") }),
    ]);
    expect(native(styles, "divide-y").warnings).toEqual([
      expect.objectContaining({ className: "divide-y", message: expect.stringContaining("dividers") }),
    ]);
  });
});
