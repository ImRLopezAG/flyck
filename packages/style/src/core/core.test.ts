import { describe, expect, test } from "vite-plus/test";
import { parseColor } from "./color";
import { compileClassName } from "./compile";
import { StyleSheet } from "./css";
import { transformClassNames } from "./jsx";
import { mapDeclarations } from "./map";
import { resolveStyle } from "./resolve";
import type { Condition } from "./types";
import { CARD_CSS } from "../../test/fixtures/card";

function sheet(css = CARD_CSS, platform = "ios") {
  const result = new StyleSheet({ platform });
  result.set("global.css", css);
  return result;
}

const resolveWith = (styles: StyleSheet, className: string, active: (condition: Condition) => boolean) => {
  const compiled = compileClassName(styles, className);
  if (compiled.kind !== "dynamic") throw new Error("expected a dynamic class list");
  return resolveStyle({ layers: compiled.descriptor.layers, table: styles.table, active }).native;
};

describe("CSS to Nitro UI props", () => {
  test("static classes compile to constant layout and style props", () => {
    const compiled = compileClassName(sheet(), "p-4 rounded-card bg-card");
    expect(compiled).toEqual({
      kind: "static",
      native: { layout: { padding: 16 }, style: { cornerRadius: 14, background: 0xfafafaff } },
      warnings: [],
    });
  });

  test("a dark-mode or press condition makes the class list dynamic, keyed by those conditions", () => {
    const styles = sheet();
    const compiled = compileClassName(
      styles,
      "p-4 rounded-card bg-card dark:bg-zinc-900 active:scale-95 transition-transform",
    );
    expect(compiled.kind).toBe("dynamic");
    if (compiled.kind !== "dynamic") return;
    expect(compiled.descriptor.deps.conditions).toEqual([
      { kind: "scheme", value: "dark" },
      { kind: "state", value: "active" },
    ]);
    const light = resolveWith(styles, "bg-card dark:bg-zinc-900 active:scale-95 transition-transform", () => false);
    expect(light.style).toEqual({ background: 0xfafafaff });
    expect(light.transition).toEqual({
      keys: ["translateX", "translateY", "scale", "scaleX", "scaleY", "rotate"],
      duration: 0.15,
      curve: "easeInOut",
    });
    const darkPressed = resolveWith(styles, "bg-card dark:bg-zinc-900 active:scale-95", () => true);
    expect(darkPressed.style?.scale).toBe(0.95);
    expect(darkPressed.style?.background).toBe(0x18181bff);
  });

  test("motion-reduce removes the transition while reduced motion is on", () => {
    const styles = sheet();
    const className = "transition-colors motion-reduce:transition-none";
    expect(resolveWith(styles, className, () => false).transition?.keys).toEqual(["background", "borderColor"]);
    expect(resolveWith(styles, className, (condition) => condition.kind === "motion")).toEqual({});
  });

  test("breakpoint and orientation variants become window conditions", () => {
    const styles = sheet();
    const compiled = compileClassName(styles, "p-4 sm:p-8 landscape:flex-row");
    if (compiled.kind !== "dynamic") throw new Error("expected dynamic");
    expect(compiled.descriptor.deps.conditions).toEqual([
      { kind: "width", min: 640 },
      { kind: "orientation", value: "landscape" },
    ]);
  });

  test("platform variants resolve at build time, so the other platform's styles never appear", () => {
    expect(compileClassName(sheet(CARD_CSS, "android"), "font-semibold ios:font-medium")).toMatchObject({
      kind: "static",
      native: { text: { fontWeight: "semibold" } },
    });
    expect(compileClassName(sheet(CARD_CSS, "ios"), "font-semibold ios:font-medium")).toMatchObject({
      kind: "static",
      native: { text: { fontWeight: "medium" } },
    });
    expect(sheet(CARD_CSS, "android").table.classes["ios:font-medium"]).toBeUndefined();
  });

  test("CSS Nitro UI cannot render produces a warning naming the declaration", () => {
    const { warnings } = compileClassName(sheet(), "grid float-left hover:opacity-50 before:content-none p-4");
    expect(warnings.map((warning) => [warning.className, warning.message])).toEqual([
      ["grid", "`display: grid` is not supported by Nitro UI; use flex rows and columns"],
      ["float-left", "`float: left` is not supported by Nitro UI"],
      ["hover:opacity-50", "`:hover` is not supported by Nitro UI"],
      ["before:content-none", "`::before` is not supported by Nitro UI"],
    ]);
  });
});

describe("declaration mapping", () => {
  test("hex, rgb, hsl, oklch and color-mix colours become 0xRRGGBBAA", () => {
    expect(parseColor("#ff000080")).toBe(0xff000080);
    expect(parseColor("#0f08")).toBe(0x00ff0088);
    expect(parseColor("rgb(0 0 0 / 0.1)")).toBe(0x0000001a);
    expect(parseColor("rgba(255, 255, 255, .5)")).toBe(0xffffff80);
    expect(parseColor("hsl(0 100% 50%)")).toBe(0xff0000ff);
    expect(parseColor("oklch(62.8% 0.2577 29.23)")).toBe(0xff0000ff);
    expect(parseColor("color-mix(in oklab, #000 50%, transparent)")).toBe(0x00000080);
    expect(parseColor("currentcolor")).toBeNull();
  });

  test("linear-gradient becomes the native gradient", () => {
    const { native } = mapDeclarations([
      ["background-image", "linear-gradient(to right in oklab, #ef4444 0%, #3b82f6 100%)"],
    ]);
    expect(native.style?.background).toEqual({
      type: "linear-gradient",
      colors: [0xef4444ff, 0x3b82f6ff],
      locations: [0, 1],
      start: { x: 0, y: 0.5 },
      end: { x: 1, y: 0.5 },
    });
  });

  test("box-shadow becomes a boxShadow array, dropping Tailwind's transparent placeholders", () => {
    const { native } = mapDeclarations([
      ["box-shadow", "0 0 #0000, 0 0 #0000, 0 4px 6px -1px #0000001a, 0 2px 4px -2px #0000001a"],
    ]);
    expect(native.style?.boxShadow).toEqual([
      { offsetX: 0, offsetY: 4, blurRadius: 6, spreadDistance: -1, color: 0x0000001a },
      { offsetX: 0, offsetY: 2, blurRadius: 4, spreadDistance: -2, color: 0x0000001a },
    ]);
  });

  test("text, transform and edge declarations land on the right props", () => {
    const { native } = mapDeclarations([
      ["font-size", "1.125rem"],
      ["line-height", "calc(1.75 / 1.125)"],
      ["color", "#fff"],
      ["transform", "translateY(4px) rotate(45deg) scale(1.1)"],
      ["padding-inline", "8px"],
      ["margin", "0 auto"],
    ]);
    expect(native.text).toEqual({ fontSize: 18, lineHeight: 28, color: 0xffffffff });
    expect(native.style).toEqual({ translateY: 4, rotate: 45, scale: 1.1 });
    expect(native.layout).toEqual({
      paddingHorizontal: 8,
      marginTop: 0,
      marginRight: "auto",
      marginBottom: 0,
      marginLeft: "auto",
    });
  });

  test("a value Nitro UI cannot use keeps the earlier fallback, as a browser would", () => {
    const { native, warnings } = mapDeclarations([
      ["color", "#ba0d01"],
      ["color", "lab(40% 62 55)"],
    ]);
    expect(native.text?.color).toBe(0xba0d01ff);
    expect(warnings).toEqual([]);
  });

  test("safe-area env() reads the insets it is given", () => {
    const decls = [["padding-bottom", "max(env(safe-area-inset-bottom), calc(.25rem * 4))"]] as const;
    expect(mapDeclarations(decls, { safeArea: { top: 47, right: 0, bottom: 34, left: 0 } }).native.layout).toEqual({
      paddingBottom: 34,
    });
    expect(mapDeclarations(decls, { safeArea: { top: 0, right: 0, bottom: 0, left: 0 } }).native.layout).toEqual({
      paddingBottom: 16,
    });
  });
});

describe("className transform", () => {
  const options = (styles: StyleSheet) => ({
    compile: (className: string) => compileClassName(styles, className),
    runtime: "@flyck/style",
  });

  test("a static class list becomes a hoisted constant spread onto the element", () => {
    const source = `import { View } from "nitro-ui-renderer";\nexport const A = () => <View className="p-4 rounded-card bg-card" />;\n`;
    const result = transformClassNames(source, "/app/src/a.tsx", options(sheet()))!;
    expect(result.code).toContain(
      `const __nitroStyle0 = {"layout":{"padding":16},"style":{"cornerRadius":14,"background":4210752255}};`,
    );
    expect(result.code).toContain("<View {...__nitroStyle0} />");
    expect(result.code).not.toContain("Styled");
  });

  test("a conditional class list renders through Styled with a hoisted descriptor", () => {
    const source = `import { View } from "nitro-ui-renderer";\nexport const A = () => <View className="bg-card dark:bg-zinc-900">x</View>;\n`;
    const result = transformClassNames(source, "/app/src/a.tsx", options(sheet()))!;
    expect(result.code).toContain(`import { Styled as __NitroStyled } from "@flyck/style";`);
    expect(result.code).toContain("<__NitroStyled __c={View} __s={__nitroStyle0}>x</__NitroStyled>");
    expect(result.code).toMatch(/const __nitroStyle0 = \{"layers":/);
  });

  test("an expression class list is resolved at runtime, and Text elements receive text props", () => {
    const source = `export const A = ({ on }) => <Text className={cn(on && "font-semibold", "p-4")} />;\n`;
    const result = transformClassNames(source, "/app/src/a.tsx", options(sheet()))!;
    expect(result.code).toContain(`<__NitroStyled __c={Text} __t __s={cn(on && "font-semibold", "p-4")} />`);
  });

  test("a choice between static class lists picks between hoisted constants, without Styled", () => {
    const source = `export const A = ({ on }) => <Text className={on ? "font-semibold" : "p-4"} />;\n`;
    const result = transformClassNames(source, "/app/src/a.tsx", options(sheet()))!;
    expect(result.code).toContain(`<Text {...(on) ? __nitroStyle0 : __nitroStyle1} />`);
    expect(result.code).toContain(`const __nitroStyle0 = {"fontWeight":"semibold"};`);
    expect(result.code).toContain(`const __nitroStyle1 = {"layout":{"padding":16}};`);
    expect(result.code).not.toContain("Styled");
  });

  test("StyleX's compiled props(a, cond && b) picks between hoisted constants, or descriptors when one has conditions", () => {
    const pick = (b: string) =>
      `import { stylex } from "@stylexjs/stylex";\nexport const A = ({ on }) => <View {...{ 0: { className: "p-4" }, 1: { className: "${b}" } }[!!on << 0]} />;\n`;
    const options_ = { ...options(sheet()), stylexSources: ["@stylexjs/stylex"] };
    const fixed = transformClassNames(pick("p-4 bg-card"), "/app/src/a.tsx", options_)!;
    expect(fixed.code).toContain(`<View {...{0: __nitroStyle0, 1: __nitroStyle1}[!!on << 0]} />`);
    expect(fixed.code).not.toContain("Styled");
    const themed = transformClassNames(pick("p-4 dark:bg-zinc-900"), "/app/src/a.tsx", options_)!;
    expect(themed.code).toContain(`<__NitroStyled __c={View} __s={{0: __nitroStyle0, 1: __nitroStyle1}[!!on << 0]} />`);
    expect(themed.code).toContain(`const __nitroStyle0 = {"native":{"layout":{"padding":16}}};`);
    expect(themed.code).toMatch(/const __nitroStyle1 = \{"layers":/);
  });

  test("a static class list next to a plain spread merges through Styled instead of replacing the spread's layout", () => {
    const source = `export const A = (rest) => <View {...rest} className="p-4" />;\n`;
    const result = transformClassNames(source, "/app/src/a.tsx", options(sheet()))!;
    expect(result.code).toContain("<__NitroStyled __c={View} {...rest} __s={__nitroStyle0} />");
    expect(result.code).toContain(`const __nitroStyle0 = {"native":{"layout":{"padding":16}}};`);
  });
});
