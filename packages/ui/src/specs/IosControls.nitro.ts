import { iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/IosColorPicker";
export * from "#nitro/IosGauge";
export * from "#nitro/IosDisclosure";
export * from "#nitro/IosPopover";
export * from "#nitro/IosCarousel";

/** A colour picked from the system colour picker: a UIColorWell. */
@iOS({ language: "swift", implementation: { className: "HybridIosColorPicker" } })
export declare class IosColorPicker extends View {
  public constructor();
  /** The picked colour as 0xRRGGBBAA. */
  color: number;
  /** The picker sheet's title. */
  title: string;
  supportsAlpha: boolean;
  onChange?: (color: number) => void;
}

/** A value within a range shown as a SwiftUI Gauge. */
@iOS({ language: "swift", implementation: { className: "HybridIosGauge" } })
export declare class IosGauge extends View {
  public constructor();
  value: number;
  minimum: number;
  maximum: number;
  label: string;
  /** `linear` or `circular`. */
  gaugeStyle: string;
  /** The accent colour as 0xRRGGBBAA, from the app theme's primary; -1 for the platform's own. */
  tintColor: number;
}

/** The title row of a disclosure group: a UIButton with a chevron that turns when expanded. */
@iOS({ language: "swift", implementation: { className: "HybridIosDisclosure" } })
export declare class IosDisclosure extends View {
  public constructor();
  title: string;
  expanded: boolean;
  /** The accent colour as 0xRRGGBBAA, from the app theme's primary; -1 for the platform's own. */
  tintColor: number;
  onToggle?: (expanded: boolean) => void;
}

/** Shows its children in a popover pointing at the view it sits in. */
@iOS({ language: "swift", implementation: { className: "HybridIosPopover" } })
export declare class IosPopover extends View {
  public constructor();
  open: boolean;
  onDismiss?: () => void;
}

/** One tile of a carousel. */
export interface IosCarouselItem {
  title: string;
  /** The tile's colour as 0xRRGGBBAA; -1 for `tintColor`. */
  color: number;
  /** An SF Symbol name, drawn centred; empty for none. */
  icon: string;
}

/** A horizontal row of tiles that snaps to them: a SwiftUI ScrollView with view-aligned scrolling. */
@iOS({ language: "swift", implementation: { className: "HybridIosCarousel" } })
export declare class IosCarousel extends View {
  public constructor();
  items: IosCarouselItem[];
  /** The width of a tile in points. */
  itemWidth: number;
  /** Corner radius in points; -1 for the default. */
  shapeRadius: number;
  /** The colour of tiles without one, as 0xRRGGBBAA, from the app theme's primary; -1 for the accent colour. */
  tintColor: number;
  onItemPress?: (index: number) => void;
}
