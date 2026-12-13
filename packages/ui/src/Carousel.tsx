import { Platform } from "nitro-ui-core";
import { processColor, type SharedViewProps } from "nitro-ui-renderer";
import { useMemo, type ReactNode } from "react";
import { iconName, type PlatformIcon } from "flyck/kit";
import { rgba, useMaterialTheme } from "./base/materialTheme";
import { useControlTint } from "./base/controls";
import { useStableCallback } from "./base/controlled";
import { NativeCarousel } from "./android/native";
import { NativeIosCarousel } from "./ios/native";

/** One item of a {@link Carousel}. */
export interface CarouselItem {
  title: string;
  /** The item's colour; the theme's primary (the MaterialTheme's on Android) by default. */
  color?: string;
  /** Drawn centred: an SF Symbol name on iOS, a drawable resource name on Android, or one per platform. */
  icon?: string | PlatformIcon;
}

/** Props a carousel has on both platforms. */
export interface CarouselOptions {
  items: readonly CarouselItem[];
  /** The width of an item; 186 by default. */
  itemWidth?: number;
  /** Corner radius; 24 on iOS, the MaterialTheme's large shape on Android. */
  radius?: number;
  onItemPress?: (index: number) => void;
}

/** Android options; they win over the shared props. */
export interface AndroidCarouselOptions extends Partial<CarouselOptions> {
  /** Material's carousel strategies; defaults to `multiBrowse`. */
  strategy?: "multiBrowse" | "hero" | "uncontained";
}

/** Props for a {@link Carousel}; `ios` and `android` win over the shared props. */
export type CarouselProps = Omit<SharedViewProps, "children"> &
  CarouselOptions & { ios?: Partial<CarouselOptions>; android?: AndroidCarouselOptions };

/**
 * A horizontal row of coloured tiles to browse, 196 tall unless laid out otherwise: a SwiftUI
 * ScrollView that snaps to its tiles on iOS (iOS 17 and later; it scrolls freely on iOS 16) and
 * Material's carousel, whose items shrink toward the edges, on Android.
 */
export function Carousel(props: CarouselProps): ReactNode {
  const { ios, android, ...shared } = props;
  if (Platform.OS === "android") return <MaterialCarousel {...shared} {...android} />;
  return <TileCarousel {...shared} {...ios} />;
}

function TileCarousel(props: Omit<SharedViewProps, "children"> & CarouselOptions): ReactNode {
  const { items, itemWidth, radius, onItemPress, layout, ...view } = props;
  const tintColor = useControlTint();
  const nativeItems = useMemo(
    () =>
      items.map((item) => ({
        title: item.title,
        color: item.color === undefined ? -1 : (processColor(item.color) as number),
        icon: iconName(item.icon) ?? "",
      })),
    [items],
  );
  return (
    <NativeIosCarousel
      {...view}
      layout={{ height: 196, ...layout }}
      items={nativeItems}
      itemWidth={itemWidth ?? 186}
      shapeRadius={radius ?? -1}
      tintColor={tintColor}
      onItemPress={useStableCallback(onItemPress)}
    />
  );
}

/** Props for a {@link MaterialCarousel}, `@flyck/ui/android`'s Carousel. */
export interface MaterialCarouselProps extends Omit<SharedViewProps, "children"> {
  items: readonly CarouselItem[];
  /** Material's carousel strategies; defaults to `multiBrowse`. */
  strategy?: "multiBrowse" | "hero" | "uncontained";
  /** The width of a large item in dp; defaults to 186. */
  itemWidth?: number;
  /** Corner radius in dp; the MaterialTheme's large shape by default. */
  radius?: number;
  onItemPress?: (index: number) => void;
}

/** A Material carousel: a RecyclerView with CarouselLayoutManager, 196dp tall unless laid out otherwise. */
export function MaterialCarousel(props: MaterialCarouselProps): ReactNode {
  const { items, strategy, itemWidth, radius, onItemPress, layout, ...view } = props;
  const theme = useMaterialTheme();
  const primary = theme.colors.primary;
  const nativeItems = useMemo(
    () =>
      items.map((item) => ({
        title: item.title,
        color: rgba(item.color ?? primary),
        icon: iconName(item.icon) ?? "",
      })),
    [items, primary],
  );
  return (
    <NativeCarousel
      {...view}
      layout={{ height: 196, ...layout }}
      items={nativeItems}
      strategy={strategy ?? "multiBrowse"}
      itemWidth={itemWidth ?? 186}
      shapeRadius={radius ?? theme.shapes.large ?? -1}
      onItemPress={useStableCallback(onItemPress)}
    />
  );
}
