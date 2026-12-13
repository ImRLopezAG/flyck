import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { provideThemeStyles, type StyledViewInspector as StyleInspector } from "flyck/kit";

const targets: StyleInspector[] = [];
provideThemeStyles({
  setRootVariables: () => {},
  inspectStyledViews(target: StyleInspector) {
    targets.push(target);
    return () => targets.splice(targets.indexOf(target), 1);
  },
});

import { styledView, styledViewHandles, styledViews, watchStyles } from "./styles";

afterEach(() => {
  targets.length = 0;
});

describe("styled views for the devtools", () => {
  it("lists each mounted styled view's resolved layout and style, and drops an unmounted one", () => {
    const changes = vi.fn();
    const stop = watchStyles(changes);
    expect(targets).toHaveLength(1);
    targets[0]!.report({
      id: "styled-1",
      component: "View",
      className: "p-4 bg-theme-card",
      native: { layout: { padding: 16 }, style: { background: 0xf2f2f7ff } },
    });
    expect(changes).toHaveBeenCalledTimes(1);
    expect(styledViews()).toEqual([
      {
        id: "styled-1",
        component: "View",
        className: "p-4 bg-theme-card",
        layout: { padding: 16 },
        style: { background: "#F2F2F7" },
      },
    ]);
    targets[0]!.remove("styled-1");
    expect(styledViews()).toEqual([]);
    stop();
    expect(targets).toHaveLength(0);
  });

  it("writes themed and translucent colours as hex, at any depth under a colour prop", () => {
    const stop = watchStyles(() => {});
    targets[0]!.report({
      id: "styled-3",
      component: "View",
      className: "border border-theme-separator bg-black/50",
      native: {
        layout: { borderWidth: 1 },
        style: {
          borderColor: { light: 3520190207, dark: 0x38383aff },
          background: 0x00000080,
          shadow: { color: -16777216, opacity: 0.5 },
          cornerRadius: 8,
        },
      },
    });
    expect(styledViews()[0]).toMatchObject({
      layout: { borderWidth: 1 },
      style: {
        borderColor: { light: "#D1D1D6", dark: "#38383A" },
        background: "#00000080",
        shadow: { color: "#FF000000", opacity: 0.5 },
        cornerRadius: 8,
      },
    });
    stop();
  });

  it("an unchanged report does not publish again", () => {
    const changes = vi.fn();
    const stop = watchStyles(changes);
    const view = { id: "styled-2", component: "Text", className: "text-lg", native: { text: { fontSize: 18 } } };
    targets[0]!.report(view);
    targets[0]!.report({ ...view, native: { text: { fontSize: 18 } } });
    expect(changes).toHaveBeenCalledTimes(1);
    expect(styledViews()[0]).toMatchObject({ text: { fontSize: 18 } });
    stop();
  });

  it("several windows share one inspector, which stops with the last of them", () => {
    const stopA = watchStyles(() => {});
    const stopB = watchStyles(() => {});
    expect(targets).toHaveLength(1);
    stopA();
    expect(targets).toHaveLength(1);
    stopB();
    expect(targets).toHaveLength(0);
    expect(styledViews()).toEqual([]);
  });

  it("keeps each view's native reader for tap inspection, never in a snapshot, and drops it on unmount", () => {
    const stop = watchStyles(() => {});
    const native = { tag: 7 };
    targets[0]!.report({ id: "styled-5", component: "View", className: "p-2", native: {}, view: () => native });
    expect(styledViewHandles().map((handle) => [handle.id, handle.view()])).toEqual([["styled-5", native]]);
    expect(styledView("styled-5")).toEqual({ id: "styled-5", component: "View", className: "p-2" });
    expect(JSON.stringify(styledViews())).not.toContain("view");
    targets[0]!.remove("styled-5");
    expect(styledViewHandles()).toEqual([]);
    expect(styledView("styled-5")).toBeUndefined();
    targets[0]!.report({ id: "styled-6", component: "View", className: "", native: {}, view: () => native });
    stop();
    expect(styledViewHandles()).toEqual([]);
  });
});
