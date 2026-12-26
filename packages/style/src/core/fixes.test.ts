import { describe, expect, test } from "vite-plus/test";
import { compileClassName } from "./compile";
import { StyleSheet } from "./css";
import { mapDeclarations } from "./map";
import { classLayers, resolveStyle } from "./resolve";
import { parseLength, splitTopLevel, substituteVars } from "./values";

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

describe("class names", () => {
  test("unknown prototype names have no layers", () => {
    for (const name of ["constructor", "toString", "__proto__"])
      expect(classLayers({ classes: {} }, [name])).toEqual([]);
  });
  test("a constructor class compiles like any other class", () => {
    expect(native(sheet(".constructor { opacity: .5 }"), "constructor").native).toEqual({ style: { opacity: 0.5 } });
  });
});

describe("CSS values", () => {
  test("clamp gives the minimum precedence over a crossed maximum", () => {
    expect(parseLength("clamp(10px, 0px, 0px)")).toBe(10);
    expect(parseLength("clamp(0px, 5px, 10px)")).toBe(5);
    const styles = sheet(".bounded { --min: 10px; width: clamp(var(--min), 0px, 0px) }");
    expect(
      resolveStyle({ layers: classLayers(styles.table, ["bounded"]), table: styles.table, active: () => true }).native
        .layout,
    ).toEqual({ width: 10 });
  });
  test("invalid variable values use the consumer fallback", () => {
    const styles = sheet(".fallback { --x: var(--missing); width: var(--x, 8px) }");
    expect(
      resolveStyle({ layers: classLayers(styles.table, ["fallback"]), table: styles.table, active: () => true }).native
        .layout,
    ).toEqual({ width: 8 });
  });
  test("cycles remain invalid even when their definitions contain fallbacks", () => {
    for (const vars of [
      { "--x": "var(--x)" },
      { "--x": "var(--y)", "--y": "var(--x)" },
      { "--x": "var(--x, 1px)" },
      { "--x": "var(--y, 1px)", "--y": "var(--x, 2px)" },
    ]) {
      const lookup = (name: string) => (vars as Record<string, string>)[name];
      expect(substituteVars("var(--x)", lookup)).toBeNull();
      expect(substituteVars("var(--x, 8px)", lookup)).toBe("8px");
    }
  });
  test("a cyclic custom property stays invalid when inherited", () => {
    const styles = sheet(".parent { --x: var(--x, 4px); width: var(--x, 8px) } .child { width: var(--x, 8px) }");
    const input = { table: styles.table, active: () => true };
    const parent = resolveStyle({ ...input, layers: classLayers(styles.table, ["parent"]) });
    const child = resolveStyle({ ...input, layers: classLayers(styles.table, ["child"]), inherited: parent.vars });

    expect(parent.native.layout).toEqual({ width: 8 });
    expect(child.native.layout).toEqual({ width: 8 });
  });
  test("repeated failing fallback branches keep variable lookups bounded", () => {
    const vars = new Map(
      Array.from({ length: 16 }, (_, index) => [`--${index}`, `var(--${index + 1}, var(--${index + 1}))`]),
    );
    let lookups = 0;
    const resolved = substituteVars("var(--0, 8px)", (name) => {
      lookups++;
      return vars.get(name);
    });

    expect(resolved).toBe("8px");
    expect(lookups).toBeLessThan(300);
  });
  test("escaped quotes keep commas inside a quoted value", () => {
    expect(splitTopLevel(String.raw`"a\",b",tail`, ",")).toEqual([String.raw`"a\",b"`, "tail"]);
  });
});
