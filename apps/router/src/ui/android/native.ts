import { NitroModules } from "nitro-core";
import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import type {
  AndroidBadge,
  AndroidCard,
  AndroidCarousel,
  AndroidCarouselItem,
  AndroidCheckbox,
  AndroidChip,
  AndroidFab,
  AndroidRadioButton,
  AndroidSplitButton,
  AndroidToggleButton,
  AndroidTooltip,
} from "../../specs/AndroidControls.nitro";

export interface NativeBadgeProps extends SharedViewProps {
  text: string;
  containerColor: number;
  contentColor: number;
}

export interface NativeCardProps extends SharedViewProps {
  variant: string;
  containerColor: number;
  strokeColor: number;
  shapeRadius: number;
  shadowElevation: number;
  pressable: boolean;
  onPress: () => void;
}

export interface NativeChipProps extends SharedViewProps {
  text: string;
  icon: string;
  chipStyle: string;
  selected: boolean;
  closable: boolean;
  disabled: boolean;
  containerColor: number;
  tintColor: number;
  shapeRadius: number;
  onPress: () => void;
  onClose: () => void;
}

export interface NativeCheckboxProps extends SharedViewProps {
  checked: boolean;
  label: string;
  disabled: boolean;
  tintColor: number;
  onChange: (checked: boolean) => void;
}

export interface NativeRadioButtonProps extends SharedViewProps {
  selected: boolean;
  label: string;
  disabled: boolean;
  tintColor: number;
  onPress: () => void;
}

export interface NativeFabProps extends SharedViewProps {
  icon: string;
  text: string;
  size: string;
  containerColor: number;
  contentColor: number;
  onPress: () => void;
}

export interface NativeTooltipProps extends SharedViewProps {
  text: string;
}

export interface NativeToggleButtonProps extends SharedViewProps {
  title: string;
  icon: string;
  checked: boolean;
  disabled: boolean;
  tintColor: number;
  onChange: (checked: boolean) => void;
}

export interface NativeSplitButtonProps extends SharedViewProps {
  title: string;
  icon: string;
  menu: string[];
  disabled: boolean;
  tintColor: number;
  onPress: () => void;
  onMenuSelect: (index: number) => void;
}

export interface NativeCarouselProps extends SharedViewProps {
  items: AndroidCarouselItem[];
  strategy: string;
  itemWidth: number;
  shapeRadius: number;
  onItemPress: (index: number) => void;
}

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    NitroRouterAndroidBadge: { view: AndroidBadge; props: NativeBadgeProps };
    NitroRouterAndroidCard: { view: AndroidCard; props: NativeCardProps };
    NitroRouterAndroidChip: { view: AndroidChip; props: NativeChipProps };
    NitroRouterAndroidCheckbox: { view: AndroidCheckbox; props: NativeCheckboxProps };
    NitroRouterAndroidRadioButton: { view: AndroidRadioButton; props: NativeRadioButtonProps };
    NitroRouterAndroidFab: { view: AndroidFab; props: NativeFabProps };
    NitroRouterAndroidTooltip: { view: AndroidTooltip; props: NativeTooltipProps };
    NitroRouterAndroidToggleButton: { view: AndroidToggleButton; props: NativeToggleButtonProps };
    NitroRouterAndroidSplitButton: { view: AndroidSplitButton; props: NativeSplitButtonProps };
    NitroRouterAndroidCarousel: { view: AndroidCarousel; props: NativeCarouselProps };
  }
}

// What nitrogen's generated binding does; importing that CommonJS file would bundle it into dist.
const create = <T>(name: string) =>
  new (NitroModules.getHybridClass(`nitrorouter.${name}`) as new () => T)();

/** Registers a view whose every prop is a plain native property of the same name. */
function register(name: string, keys: readonly string[]) {
  const setters = Object.fromEntries(
    keys.map((key) => [
      key,
      (view: Record<string, unknown>, value: unknown) => {
        view[key] = value;
      },
    ]),
  );
  return registerView(`NitroRouter${name}` as never, (() => create(name)) as never, {
    ...viewPropsSetters,
    ...setters,
  } as never);
}

export const NativeBadge = register("AndroidBadge", ["text", "containerColor", "contentColor"]) as ReturnType<
  typeof registerView<"NitroRouterAndroidBadge">
>;
export const NativeCard = register("AndroidCard", [
  "variant",
  "containerColor",
  "strokeColor",
  "shapeRadius",
  "shadowElevation",
  "pressable",
  "onPress",
]) as ReturnType<typeof registerView<"NitroRouterAndroidCard">>;
export const NativeChip = register("AndroidChip", [
  "text",
  "icon",
  "chipStyle",
  "selected",
  "closable",
  "disabled",
  "containerColor",
  "tintColor",
  "shapeRadius",
  "onPress",
  "onClose",
]) as ReturnType<typeof registerView<"NitroRouterAndroidChip">>;
export const NativeCheckbox = register("AndroidCheckbox", [
  "checked",
  "label",
  "disabled",
  "tintColor",
  "onChange",
]) as ReturnType<typeof registerView<"NitroRouterAndroidCheckbox">>;
export const NativeRadioButton = register("AndroidRadioButton", [
  "selected",
  "label",
  "disabled",
  "tintColor",
  "onPress",
]) as ReturnType<typeof registerView<"NitroRouterAndroidRadioButton">>;
export const NativeFab = register("AndroidFab", [
  "icon",
  "text",
  "size",
  "containerColor",
  "contentColor",
  "onPress",
]) as ReturnType<typeof registerView<"NitroRouterAndroidFab">>;
export const NativeTooltip = register("AndroidTooltip", ["text"]) as ReturnType<
  typeof registerView<"NitroRouterAndroidTooltip">
>;
export const NativeToggleButton = register("AndroidToggleButton", [
  "title",
  "icon",
  "checked",
  "disabled",
  "tintColor",
  "onChange",
]) as ReturnType<typeof registerView<"NitroRouterAndroidToggleButton">>;
export const NativeSplitButton = register("AndroidSplitButton", [
  "title",
  "icon",
  "menu",
  "disabled",
  "tintColor",
  "onPress",
  "onMenuSelect",
]) as ReturnType<typeof registerView<"NitroRouterAndroidSplitButton">>;
export const NativeCarousel = register("AndroidCarousel", [
  "items",
  "strategy",
  "itemWidth",
  "shapeRadius",
  "onItemPress",
]) as ReturnType<typeof registerView<"NitroRouterAndroidCarousel">>;
