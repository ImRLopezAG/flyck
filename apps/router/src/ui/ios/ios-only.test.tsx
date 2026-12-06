import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vite-plus/test";
import { renderedNativeViews } from "../../../test/stubs/nitro-ui-renderer";
import { ColorPicker, DisclosureGroup, Gauge, Popover } from "./index";

function draw(element: ReactElement) {
  renderedNativeViews.length = 0;
  return renderToString(element);
}

const view = (name: string) => renderedNativeViews.find((rendered) => rendered.name === name)!;

describe("iOS-only components", () => {
  it("ColorPicker passes the colour as 0xRRGGBBAA and reports picks as #RRGGBBAA", () => {
    const onChange = vi.fn();
    draw(<ColorPicker value={0xff0000ff} title="Accent" onChange={onChange} />);
    const picker = view("NitroRouterIosColorPicker");
    expect(picker.props).toMatchObject({ color: 0xff0000ff, title: "Accent", supportsAlpha: true });
    (picker.props.onChange as (color: number) => void)(0x00ff0080);
    expect(onChange).toHaveBeenCalledWith("#00FF0080");
  });

  it("Gauge defaults to a linear 0...1 range with the platform tint", () => {
    draw(<Gauge value={0.4} label="Storage" />);
    expect(view("NitroRouterIosGauge").props).toMatchObject({
      value: 0.4,
      minimum: 0,
      maximum: 1,
      label: "Storage",
      gaugeStyle: "linear",
      tintColor: -1,
    });
  });

  it("DisclosureGroup hides its children until expanded", () => {
    expect(draw(<DisclosureGroup title="More">hidden-child</DisclosureGroup>)).not.toContain(
      "hidden-child",
    );
    expect(
      draw(
        <DisclosureGroup title="More" expanded>
          shown-child
        </DisclosureGroup>,
      ),
    ).toContain("shown-child");
    expect(view("NitroRouterIosDisclosure").props).toMatchObject({ title: "More", expanded: true });
  });

  it("Popover renders its anchor and passes open to the native popover", () => {
    const html = draw(
      <Popover open content="popover-body">
        anchor
      </Popover>,
    );
    expect(html).toContain("anchor");
    expect(view("NitroRouterIosPopover").props).toMatchObject({ open: true });
  });
});
