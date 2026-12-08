import { colorScheme, renders, View } from "../../test/stubs/nitro-ui-renderer";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeAll, describe, expect, test, vi } from "vite-plus/test";
import { compileClassName } from "../core/compile";
import { StyleSheet } from "../core/css";
import { sharedStyles, validateSharedOptions } from "../core/plugin";
import { Styled } from "./Styled";
import { registerStyleTable, setRootVariables } from "./table";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Unconditional root variables: only runtime ones keep their classes dynamic.
const CSS = `
:root { --color-theme-brand: #111111; --radius: 4px; --accent: #333333; --spacing: 4px; }
@layer utilities {
  .bg-brand { background-color: var(--color-theme-brand); }
  .rounded-r { border-radius: var(--radius); }
  .bg-accent { background-color: var(--accent); }
  .p-s { padding: var(--spacing); }
}`;

const styles = new StyleSheet({ platform: "ios" });
styles.addRuntimeVariables(["--accent"]);
styles.set("vars.css", CSS);
beforeAll(() => registerStyleTable(styles.table));

let renderer: ReactTestRenderer | undefined;
afterEach(() => {
  act(() => renderer?.unmount());
  renderer = undefined;
  renders.length = 0;
  act(() => {
    colorScheme.set("light");
    setRootVariables("runtime-test", undefined);
  });
  vi.restoreAllMocks();
});

const background = () =>
  (renders.filter((r) => r.props.testID === "v").at(-1)!.props.style as { background?: number }).background;

describe("runtime root variables", () => {
  test("a class reading an unconditional --color-theme-* variable compiles as dynamic", () => {
    expect(compileClassName(styles, "bg-brand").kind).toBe("dynamic");
  });

  test("a class reading a variable listed in runtimeVariables compiles as dynamic", () => {
    expect(compileClassName(styles, "bg-accent").kind).toBe("dynamic");
  });

  test("other unconditional root variables still compile to constants", () => {
    expect(compileClassName(styles, "rounded-r").kind).toBe("static");
    expect(compileClassName(styles, "p-s").kind).toBe("static");
  });

  test("a mounted view reading a --color-theme-* variable follows setRootVariables", () => {
    const compiled = compileClassName(styles, "bg-brand");
    if (compiled.kind !== "dynamic") throw new Error("expected dynamic");
    act(() => {
      renderer = create(<Styled __c={View} __s={compiled.descriptor} testID="v" />);
    });
    expect(background()).toBe(0x111111ff);
    act(() => setRootVariables("runtime-test", { all: { "--color-theme-brand": "#ff0000ff" } }));
    expect(background()).toBe(0xff0000ff);
  });

  test("setting a non-runtime variable warns once, naming it and the option", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    act(() => setRootVariables("runtime-test", { all: { "--spacing": "8px", "--color-theme-brand": "#000000ff" } }));
    act(() => setRootVariables("runtime-test", { light: { "--spacing": "9px", "--accent": "#000000ff" } }));
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toContain("--spacing");
    expect(warn.mock.calls[0]![0]).toContain("runtimeVariables");
  });
});

describe("runtimeVariables option", () => {
  test("reaches the shared sheet's table", () => {
    const shared = sharedStyles({ root: "/runtime-vars-app", platform: "ios" }, "tailwind", {
      runtimeVariables: ["--radius"],
    });
    shared.sheet.set("x.css", ":root { --radius: 4px; } @layer utilities { .r { border-radius: var(--radius); } }");
    expect(shared.sheet.table.runtime).toEqual(["--radius"]);
    expect(compileClassName(shared.sheet, "r").kind).toBe("dynamic");
  });

  test("is validated", () => {
    expect(() => validateSharedOptions("tailwind", { runtimeVariables: "--radius" })).toThrow(/runtimeVariables/);
    expect(() => validateSharedOptions("tailwind", { runtimeVariables: ["radius"] })).toThrow(/runtimeVariables/);
    expect(() => validateSharedOptions("tailwind", { runtimeVariables: ["--radius"] })).not.toThrow();
  });
});

describe("palette colours", () => {
  test("a Tailwind palette variable such as --color-zinc-900 is not runtime, so its class stays a constant", async () => {
    const { isRuntimeVariable } = await import("../core/resolve");
    expect(isRuntimeVariable("--color-zinc-900", undefined)).toBe(false);
    expect(isRuntimeVariable("--color-theme-primary", undefined)).toBe(true);
    expect(isRuntimeVariable("--accent", ["--accent"])).toBe(true);
  });
});
