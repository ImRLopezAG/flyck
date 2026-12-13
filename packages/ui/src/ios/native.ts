import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import type {
  IosCarousel,
  IosCarouselItem,
  IosColorPicker,
  IosDisclosure,
  IosGauge,
  IosPopover,
} from "../specs/IosControls.nitro";
import { create, setters } from "../base/controls";

export interface NativeColorPickerProps extends SharedViewProps {
  color: number;
  title: string;
  supportsAlpha: boolean;
  onChange: (color: number) => void;
}

export interface NativeGaugeProps extends SharedViewProps {
  value: number;
  minimum: number;
  maximum: number;
  label: string;
  gaugeStyle: string;
  tintColor: number;
}

export interface NativeDisclosureProps extends SharedViewProps {
  title: string;
  expanded: boolean;
  tintColor: number;
  onToggle: (expanded: boolean) => void;
}

export interface NativeIosCarouselProps extends SharedViewProps {
  items: IosCarouselItem[];
  itemWidth: number;
  shapeRadius: number;
  tintColor: number;
  onItemPress: (index: number) => void;
}

export interface NativePopoverProps extends SharedViewProps {
  open: boolean;
  onDismiss: () => void;
}

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    FlyckIosColorPicker: { view: IosColorPicker; props: NativeColorPickerProps };
    FlyckIosGauge: { view: IosGauge; props: NativeGaugeProps };
    FlyckIosDisclosure: { view: IosDisclosure; props: NativeDisclosureProps };
    FlyckIosPopover: { view: IosPopover; props: NativePopoverProps };
    FlyckIosCarousel: { view: IosCarousel; props: NativeIosCarouselProps };
  }
}

// What nitrogen's generated binding does; importing that CommonJS file would bundle it into dist.

export const NativeColorPicker = registerView(
  "FlyckIosColorPicker",
  () => create<IosColorPicker>("IosColorPicker"),
  { ...viewPropsSetters, ...setters<NativeColorPickerProps>(["color", "title", "supportsAlpha", "onChange"]) } as never,
);

export const NativeGauge = registerView("FlyckIosGauge", () => create<IosGauge>("IosGauge"), {
  ...viewPropsSetters,
  ...setters<NativeGaugeProps>(["value", "minimum", "maximum", "label", "gaugeStyle", "tintColor"]),
} as never);

export const NativeDisclosure = registerView(
  "FlyckIosDisclosure",
  () => create<IosDisclosure>("IosDisclosure"),
  {
    ...viewPropsSetters,
    ...setters<NativeDisclosureProps>(["title", "expanded", "tintColor", "onToggle"]),
  } as never,
);

export const NativePopover = registerView(
  "FlyckIosPopover",
  () => create<IosPopover>("IosPopover"),
  {
    ...viewPropsSetters,
    ...setters<NativePopoverProps>(["open", "onDismiss"]),
  } as never,
);


export const NativeIosCarousel = registerView("FlyckIosCarousel", () => create<IosCarousel>("IosCarousel"), {
  ...viewPropsSetters,
  ...setters<NativeIosCarouselProps>(["items", "itemWidth", "shapeRadius", "tintColor", "onItemPress"]),
} as never);
