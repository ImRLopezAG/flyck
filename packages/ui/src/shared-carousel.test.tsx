import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Platform } from "nitro-ui-core";
import { renderedNativeViews } from "../test/stubs/nitro-ui-renderer";
import * as Android from "./android/index";
import { Carousel, type CarouselItem } from "./index";

function draw(element: ReactElement) {
  renderedNativeViews.length = 0;
  return renderToString(element);
}

const native = (name: string) => renderedNativeViews.find((rendered) => rendered.name === name)!;

const items: CarouselItem[] = [
  { title: "Lisbon", color: "#4F46E5", icon: { ios: "airplane", android: "flight" } },
  { title: "Kyoto" },
];

afterEach(() => {
  Platform.OS = "ios";
});

describe("Carousel", () => {
  it("is a snapping SwiftUI tile row on iOS, with SF Symbols and the theme tint for colourless items", () => {
    const onItemPress = vi.fn();
    draw(<Carousel items={items} itemWidth={160} onItemPress={onItemPress} android={{ strategy: "hero" }} />);
    const carousel = native("FlyckIosCarousel");
    expect(carousel.props).toMatchObject({
      layout: { height: 196 },
      itemWidth: 160,
      shapeRadius: -1,
      items: [
        { title: "Lisbon", color: "#4F46E5", icon: "airplane" },
        { title: "Kyoto", color: -1, icon: "" },
      ],
    });
    expect(carousel.props.strategy).toBeUndefined();
    (carousel.props.onItemPress as (index: number) => void)(1);
    expect(onItemPress).toHaveBeenCalledWith(1);
  });

  it("is Material's carousel on Android, with its strategy under `android`", () => {
    Platform.OS = "android";
    draw(<Carousel items={items} radius={12} android={{ strategy: "hero" }} />);
    expect(native("FlyckAndroidCarousel").props).toMatchObject({
      strategy: "hero",
      itemWidth: 186,
      shapeRadius: 12,
      items: [
        { title: "Lisbon", icon: "flight" },
        { title: "Kyoto", color: -1, icon: "" },
      ],
    });
  });

  it("@flyck/ui/android's Carousel keeps `strategy` at the top level", () => {
    Platform.OS = "android";
    draw(<Android.Carousel items={items} strategy="uncontained" />);
    expect(native("FlyckAndroidCarousel").props).toMatchObject({ strategy: "uncontained" });
  });
});
