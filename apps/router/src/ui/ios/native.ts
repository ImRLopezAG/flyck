import { NitroModules } from "nitro-core";
import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import type {
  IosColorPicker,
  IosDisclosure,
  IosGauge,
  IosPopover,
  IosSwipeAction,
  IosSwipeActions,
} from "../../specs/IosControls.nitro";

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

export interface NativePopoverProps extends SharedViewProps {
  open: boolean;
  onDismiss: () => void;
}

export interface NativeSwipeActionsProps extends SharedViewProps {
  actions: IosSwipeAction[];
  tintColor: number;
  onAction: (index: number) => void;
}

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    NitroRouterIosColorPicker: { view: IosColorPicker; props: NativeColorPickerProps };
    NitroRouterIosGauge: { view: IosGauge; props: NativeGaugeProps };
    NitroRouterIosDisclosure: { view: IosDisclosure; props: NativeDisclosureProps };
    NitroRouterIosPopover: { view: IosPopover; props: NativePopoverProps };
    NitroRouterIosSwipeActions: { view: IosSwipeActions; props: NativeSwipeActionsProps };
  }
}

// What nitrogen's generated binding does; importing that CommonJS file would bundle it into dist.
const create = <T>(name: string) =>
  new (NitroModules.getHybridClass(`nitrorouter.${name}`) as new () => T)();

/** Every prop is a plain native property of the same name. */
function setters(keys: readonly string[]) {
  return Object.fromEntries(
    keys.map((key) => [
      key,
      (view: Record<string, unknown>, value: unknown) => {
        view[key] = value;
      },
    ]),
  );
}

export const NativeColorPicker = registerView(
  "NitroRouterIosColorPicker",
  () => create<IosColorPicker>("IosColorPicker"),
  { ...viewPropsSetters, ...setters(["color", "title", "supportsAlpha", "onChange"]) } as never,
);

export const NativeGauge = registerView("NitroRouterIosGauge", () => create<IosGauge>("IosGauge"), {
  ...viewPropsSetters,
  ...setters(["value", "minimum", "maximum", "label", "gaugeStyle", "tintColor"]),
} as never);

export const NativeDisclosure = registerView(
  "NitroRouterIosDisclosure",
  () => create<IosDisclosure>("IosDisclosure"),
  {
    ...viewPropsSetters,
    ...setters(["title", "expanded", "tintColor", "onToggle"]),
  } as never,
);

export const NativePopover = registerView(
  "NitroRouterIosPopover",
  () => create<IosPopover>("IosPopover"),
  {
    ...viewPropsSetters,
    ...setters(["open", "onDismiss"]),
  } as never,
);

export const NativeSwipeActions = registerView(
  "NitroRouterIosSwipeActions",
  () => create<IosSwipeActions>("IosSwipeActions"),
  { ...viewPropsSetters, ...setters(["actions", "tintColor", "onAction"]) } as never,
);
