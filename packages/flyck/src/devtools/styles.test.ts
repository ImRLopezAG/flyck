import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { provideThemeStyles, type StyledViewInspector as StyleInspector } from "../theme/styleHooks";

const targets: StyleInspector[] = [];
provideThemeStyles({
  setRootVariables: () => {},
  inspectStyledViews(target: StyleInspector) {
    targets.push(target);
    return () => targets.splice(targets.indexOf(target), 1);
  },
});

import { styledViews, watchStyles } from "./styles";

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
        style: { background: "#f2f2f7ff" },
      },
    ]);
    targets[0]!.remove("styled-1");
    expect(styledViews()).toEqual([]);
    stop();
    expect(targets).toHaveLength(0);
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
});
