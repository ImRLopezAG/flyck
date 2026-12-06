import "../../test/register";
import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import { renderedNativeViews } from "../../test/stubs/nitro-ui-renderer";
import { Button, IconButton } from "./index";

/** The props of the last native view `element` drew. */
function draw(element: ReactElement) {
  renderedNativeViews.length = 0;
  renderToString(element);
  return renderedNativeViews.at(-1)!.props as { layout?: Record<string, unknown>; style?: Record<string, unknown> };
}

/**
 * A Button given what the style plugins hand it for `<Button className="…" style={…}>`: the classes'
 * `layout`, and their `style` with the explicit one over it. The style package's tests cover that merge.
 */
const styledButton = (native: { layout?: object; style?: object }, explicit: { style?: object } = {}) => (
  <Button title="Save" layout={native.layout as never} style={{ ...native.style, ...explicit.style } as never} />
);

describe("Button default styles", () => {
  it("a Button and an IconButton keep a 44-point tap target by default", () => {
    expect(draw(<Button title="Save" />).layout).toMatchObject({ minHeight: 44, minWidth: 44 });
    expect(draw(<IconButton title="Add" icon="plus" />).layout).toMatchObject({ minHeight: 44, minWidth: 44 });
  });

  it("className styles override the defaults key by key and add to them", () => {
    const view = draw(styledButton({ layout: { minHeight: 56, marginTop: 8 }, style: { cornerRadius: 12 } }));
    expect(view.layout).toEqual({ minHeight: 56, minWidth: 44, flexShrink: 0, marginTop: 8 });
    expect(view.style).toEqual({ cornerRadius: 12 });
  });

  it("an explicit style prop still wins over className colours on a Button", () => {
    const view = draw(styledButton({ style: { background: 0xff0000ff } }, { style: { background: 0x00ff00ff } }));
    expect(view.style).toEqual({ background: 0x00ff00ff });
  });
});
