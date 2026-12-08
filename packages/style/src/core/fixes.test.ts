import { describe, expect, test } from "vite-plus/test";
import { compileClassName } from "./compile";
import { StyleSheet } from "./css";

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
