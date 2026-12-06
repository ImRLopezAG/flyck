import "../../test/register";
import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vite-plus/test";
import { Platform } from "nitro-ui-core";
import { renderedNativeViews } from "../../test/stubs/nitro-ui-renderer";
import { Form, ListItem, Section, TextField } from "./index";

function draw(element: ReactElement) {
  renderedNativeViews.length = 0;
  renderToString(element);
  return renderedNativeViews.filter((view) => view.name === "FlyckTextField").at(-1)!;
}

describe("form fields", () => {
  it("TextField in a list row or section is borderless on iOS and keeps Material's outline on Android", () => {
    const inSection = (
      <Form>
        <Section>
          <TextField value="" label="Name" />
        </Section>
      </Form>
    );
    expect(draw(inSection).props).toMatchObject({ borderless: true, layout: { marginHorizontal: 16 } });
    expect(draw(<ListItem title="Name" trailing={<TextField value="" />} />).props).toMatchObject({ borderless: true });
    Platform.OS = "android";
    try {
      expect(draw(inSection).props).toMatchObject({ borderless: false });
    } finally {
      Platform.OS = "ios";
    }
  });
});
