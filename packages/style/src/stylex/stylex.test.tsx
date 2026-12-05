import { cp, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rolldown } from "rolldown";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, describe, expect, test } from "vite-plus/test";
import { colorScheme, renders, View } from "../../test/stubs/nitro-ui-renderer";
import { compileClassName } from "../core/compile";
import { sharedStyles } from "../core/plugin";
import { resolveStyle } from "../core/resolve";
import type { Condition } from "../core/types";
import { Styled } from "../runtime/Styled";
import { registerStyleTable } from "../runtime/table";
import stylexPlugin from "./plugin";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const FIXTURE = new URL("../../test/__fixtures__/stylex-app", import.meta.url).pathname;

async function build(platform: "ios" | "android" = "ios") {
  const root = await mkdtemp(join(tmpdir(), "nitro-style-sx-"));
  await cp(FIXTURE, root, { recursive: true });
  const warnings: string[] = [];
  const bundle = await rolldown({
    input: join(root, "src/App.tsx"),
    plugins: stylexPlugin({ root, platform }),
    external: [/^nitro-ui-renderer/, /^react/, /^nitro-router/, /^@stylexjs/, /packages\/style\/(dist|src)\//],
    onLog(level, log) {
      if (level === "warn") warnings.push(log.message);
    },
  });
  const { output } = await bundle.generate({ format: "esm" });
  await bundle.close();
  const { sheet } = sharedStyles({ root, platform }, "stylex");
  return { code: output[0].code.replace(/\s+/g, ""), warnings, sheet };
}

let renderer: ReactTestRenderer | undefined;
afterEach(() => {
  act(() => renderer?.unmount());
  renderer = undefined;
  renders.length = 0;
  act(() => colorScheme.set("light"));
});

describe("StyleX front end", () => {
  test("static props() compile to hoisted constants through the shared core", async () => {
    const { code } = await build();
    expect(code).toContain('{"layout":{"padding":20},"style":{"cornerRadius":14}}');
  });

  test("a dark-mode media query and an :active transform become the same conditions as Tailwind's", async () => {
    const { code, sheet } = await build();
    // The card renders through Styled; its other siblings with only static styles do not.
    expect(code).toContain("constCard=()=>/*@__PURE__*/jsx(Styled,{__c:View,__s:__nitroStyle");
    const cardDecls = new Set([
      "padding:16px",
      "border-radius:14px",
      "background-color:#fafafa",
      "background-color:#18181b",
      "transform:scale(.95)",
      "transition-property:transform",
      "transition-duration:.15s",
    ]);
    const card = Object.entries(sheet.table.classes)
      .filter(([, layers]) => layers.every((layer) => layer.decls.every(([p, v]) => cardDecls.has(`${p}:${v}`))))
      .map(([name]) => name);
    expect(card).toHaveLength(7);
    const compiled = compileClassName(sheet, card.join(" "));
    if (compiled.kind !== "dynamic") throw new Error("expected conditions");
    expect(compiled.descriptor.deps.conditions).toEqual(
      expect.arrayContaining([
        { kind: "scheme", value: "dark" },
        { kind: "state", value: "active" },
      ]),
    );
    const resolve = (active: (condition: Condition) => boolean) =>
      resolveStyle({ layers: compiled.descriptor.layers, table: sheet.table, active }).native;
    expect(resolve(() => false)).toEqual({
      layout: { padding: 16 },
      style: { cornerRadius: 14, background: 0xfafafaff },
      transition: {
        keys: ["translateX", "translateY", "scale", "scaleX", "scaleY", "rotate"],
        duration: 0.15,
        curve: "easeInOut",
      },
    });
    expect(resolve(() => true).style).toEqual({ cornerRadius: 14, background: 0x18181bff, scale: 0.95 });
  });

  test("::before and :hover warn, naming the file and the StyleX rule", async () => {
    const { warnings } = await build();
    expect(warnings).toContainEqual(
      expect.stringMatching(
        /src\/App\.tsx: `::before` is not supported by Nitro UI \(StyleX rule `\.x\w+::before\{content:""\}`\)/,
      ),
    );
    expect(warnings).toContainEqual(
      expect.stringMatching(/src\/App\.tsx: `:hover` is not supported by Nitro UI \(StyleX rule/),
    );
    expect(warnings.some((warning) => /class `x\w+`/.test(warning))).toBe(false);
  });

  test("defineVars tokens resolve to their values, including per colour scheme, and createTheme overrides them below it", async () => {
    const { code, sheet } = await build();
    // App.tsx compiles before tokens.stylex.ts defines the token, so the view resolves it at runtime.
    expect(code).toContain("constToken=()=>/*@__PURE__*/jsx(Styled,{__c:View,__s:__nitroStyle");
    registerStyleTable(sheet.table);
    const accent = Object.entries(sheet.table.classes).find(([, layers]) =>
      layers.some((layer) =>
        layer.decls.some(([property, value]) => property === "background-color" && value.startsWith("var(--")),
      ),
    )![0];
    const token = compileClassName(sheet, accent);
    expect(token.kind).toBe("dynamic");
    const theme = Object.entries(sheet.table.classes).find(([, layers]) =>
      layers.some((layer) => layer.decls.some(([property, value]) => property.startsWith("--") && value === "#ef4444")),
    )![0];
    act(() => {
      renderer = create(
        <>
          <Styled __c={View} __s={accent} testID="plain" />
          <Styled __c={View} __s={theme} testID="theme">
            <Styled __c={View} __s={accent} testID="themed" />
          </Styled>
        </>,
      );
    });
    const last = (id: string) => renders.filter((render) => render.props.testID === id).at(-1)!.props;
    expect(last("plain").style).toEqual({ background: 0x4f46e5ff });
    expect(last("themed").style).toEqual({ background: 0xef4444ff });
  });

  test("dynamic styles pass their values as inline custom properties", async () => {
    const { code, sheet } = await build();
    expect(code).toContain("jsx(Styled,{__c:View,__sp:[stylex.props(s.sized(width))]})");
    registerStyleTable(sheet.table);
    const [sized] = Object.entries(sheet.table.classes).find(([, layers]) =>
      layers.some((layer) => layer.decls.some(([property, value]) => property === "width" && value.startsWith("var("))),
    )!;
    act(() => {
      renderer = create(
        <Styled __c={View} __sp={[{ className: sized, style: { "--x-width": "120px" } }]} testID="sized" />,
      );
    });
    expect(renders.at(-1)!.props.layout).toEqual({ width: 120 });
  });

  test("@media (min-width) follows window breakpoints", async () => {
    const { sheet } = await build();
    const wide = Object.entries(sheet.table.classes).find(([, layers]) =>
      layers.some((layer) => layer.when.some((condition) => condition.kind === "width")),
    )!;
    expect(wide[1][0]!.when).toEqual([{ kind: "width", min: 768 }]);
  });
});
