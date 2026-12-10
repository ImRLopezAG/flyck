import "../test/register";
import { Platform } from "nitro-ui-core";
import { describe, expect, it } from "vite-plus/test";
import { platformProps } from "./Button";

describe("platformProps", () => {
  it("picks only the running platform's options when both survive the build", () => {
    const props = { title: "Go", ios: { variant: "glass" }, android: { variant: "text" } };
    expect(platformProps(props)).toEqual({ title: "Go", variant: "glass" });
    Platform.OS = "android";
    try {
      expect(platformProps(props)).toEqual({ title: "Go", variant: "text" });
    } finally {
      Platform.OS = "ios";
    }
  });
});
