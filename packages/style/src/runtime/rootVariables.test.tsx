import { colorScheme, renders, View, viewsById } from "../../test/stubs/nitro-ui-renderer";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeAll, describe, expect, test } from "vite-plus/test";
import { compileClassName } from "../core/compile";
import { StyleSheet } from "../core/css";
import { inspectStyledViews, type InspectedView } from "./inspect";
import { Styled } from "./Styled";
import { registerStyleTable, setRootVariables } from "./table";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Build-time fallbacks for a variable the app replaces at runtime, per colour scheme.
const CSS = `
:root { --tone: #111111; --solid: #222222; }
@media (prefers-color-scheme: dark) { :root { --tone: #eeeeee; } }
@layer utilities {
  .bg-tone { background-color: var(--tone); }
  .p-2 { padding: 8px; }
  .bg-solid { background-color: var(--solid); }
  .pt-safe { padding-top: env(safe-area-inset-top); }
}`;

const styles = new StyleSheet({ platform: "ios" });
styles.set("tone.css", CSS);
beforeAll(() => registerStyleTable(styles.table));

let renderer: ReactTestRenderer | undefined;
afterEach(() => {
  act(() => renderer?.unmount());
  renderer = undefined;
  renders.length = 0;
  act(() => {
    colorScheme.set("light");
    setRootVariables("test", undefined);
  });
});

const descriptor = (className: string) => {
  const compiled = compileClassName(styles, className);
  if (compiled.kind !== "dynamic") throw new Error(`${className} compiled to constants`);
  return compiled.descriptor;
};
type Background = number | { light: number; dark: number } | undefined;
const background = () =>
  (renders.filter((r) => r.props.testID === "tone").at(-1)!.props.style as { background?: Background }).background;

describe("root variables set at runtime", () => {
  test("a class reading a scheme-dependent variable stays dynamic", () => {
    expect(descriptor("bg-tone").deps.conditions).toContainEqual({ kind: "scheme", value: "dark" });
  });

  test("values set at runtime win over the build's, per scheme", () => {
    const tone = descriptor("bg-tone");
    const mount = () =>
      act(() => {
        renderer?.unmount();
        renderer = create(<Styled __c={View} __s={tone} testID="tone" />);
      });
    mount();
    // The scheme follows the platform, so native gets both colours and switches between them.
    expect(background()).toEqual({ light: 0x111111ff, dark: 0xeeeeeeff });
    act(() => setRootVariables("test", { light: { "--tone": "#ff0000ff" }, dark: { "--tone": "#0000ffff" } }));
    mount();
    expect(background()).toEqual({ light: 0xff0000ff, dark: 0x0000ffff });
  });

  test("a new value re-renders a mounted view that reads it", () => {
    const tone = descriptor("bg-tone");
    act(() => {
      renderer = create(<Styled __c={View} __s={tone} testID="tone" />);
    });
    const before = renders.length;
    act(() => setRootVariables("test", { light: { "--tone": "#00ff00ff" } }));
    expect(renders.length).toBeGreaterThan(before);
  });

  test("clearing them restores the build's values", () => {
    act(() => setRootVariables("test", { light: { "--tone": "#ff0000ff" } }));
    act(() => setRootVariables("test", undefined));
    act(() => {
      renderer = create(<Styled __c={View} __s={descriptor("bg-tone")} testID="tone" />);
    });
    expect(background()).toEqual({ light: 0x111111ff, dark: 0xeeeeeeff });
  });
});

describe("root variables without a build-time condition", () => {
  const solid = () =>
    (renders.filter((r) => r.props.testID === "solid").at(-1)!.props.style as { background?: Background }).background;

  test("a mounted view whose styles have no condition still picks up a new value", () => {
    act(() => {
      renderer = create(<Styled __c={View} __s={descriptor("bg-solid pt-safe")} testID="solid" />);
    });
    expect(solid()).toBe(0x222222ff);
    act(() => setRootVariables("test", { all: { "--solid": "#00ff00ff" } }));
    expect(solid()).toBe(0x00ff00ff);
  });

  test("a runtime class list re-reads its conditions after scheme values are set", () => {
    act(() => {
      renderer = create(<Styled __c={View} __s="bg-solid" testID="solid" />);
    });
    expect(solid()).toBe(0x222222ff);
    act(() => setRootVariables("test", { light: { "--solid": "#ff0000ff" }, dark: { "--solid": "#0000ffff" } }));
    // Now that it reads a scheme-dependent value, native gets both colours, and a switch costs no JavaScript.
    expect(solid()).toEqual({ light: 0xff0000ff, dark: 0x0000ffff });
    const view = viewsById.get("solid")!;
    view.calls = [];
    const count = renders.length;
    act(() => colorScheme.set("dark"));
    expect(view.calls).toEqual([]);
    expect(renders.length).toBe(count);
  });
});

describe("inspecting styled views", () => {
  test("an inspector sees each mounted view's component, classes and resolved props, and its removal", () => {
    const seen = new Map<string, InspectedView>();
    let nativeView: unknown;
    const stop = inspectStyledViews({
      report: (view) => seen.set(view.id, view),
      remove: (id) => seen.delete(id),
    });
    act(() => {
      renderer = create(
        <Styled __c={View} __s="p-2 bg-tone" testID="tone" ref={(node: unknown) => void (nativeView ??= node)} />,
      );
    });
    const [view] = [...seen.values()];
    expect(view).toMatchObject({
      component: "View",
      className: "p-2 bg-tone",
      native: { layout: { padding: 8 }, style: { background: { light: 0x111111ff, dark: 0xeeeeeeff } } },
    });
    // Tap inspection reads the native view the ref received through the report.
    expect(nativeView).toBeTruthy();
    expect(view!.view?.()).toBe(nativeView);
    act(() => renderer!.unmount());
    renderer = undefined;
    expect(seen.size).toBe(0);
    stop();
  });

  test("without an inspector nothing is reported", () => {
    const seen: InspectedView[] = [];
    inspectStyledViews({ report: (view) => seen.push(view), remove() {} })();
    act(() => {
      renderer = create(<Styled __c={View} __s="p-2" testID="tone" />);
    });
    expect(seen).toEqual([]);
  });
});
