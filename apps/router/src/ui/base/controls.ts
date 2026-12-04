import { NitroModules } from "nitro-core";
import { processColor, registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import { useOptionalTheme } from "../../theme/useTheme";
import type {
  ControlButton,
  ControlContextMenu,
  ControlMenuAction,
  ControlSegmented,
} from "../../specs/Controls.nitro";

/** Props of the native button behind `Button`, `IconButton` and `Menu`. */
export interface NativeButtonProps extends SharedViewProps {
  title: string;
  icon?: string | undefined;
  iconOnly: boolean;
  role: string;
  size: string;
  variant: string;
  disabled: boolean;
  loading: boolean;
  tintColor: number;
  menu: ControlMenuAction[];
  onPress: () => void;
  onPressIn: () => void;
  onMenuOpen: () => void;
  onMenuSelect: (index: number) => void;
}

/** Props of the native view behind `ContextMenu`. */
export interface NativeContextMenuProps extends SharedViewProps {
  menu: ControlMenuAction[];
  onMenuOpen: () => void;
  onMenuSelect: (index: number) => void;
}

/** Props of the native view behind `SegmentedControl`. */
export interface NativeSegmentedProps extends SharedViewProps {
  segments: string[];
  selectedIndex: number;
  disabled: boolean;
  tintColor: number;
  onChange: (index: number) => void;
}

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    NitroRouterButton: { view: ControlButton; props: NativeButtonProps };
    NitroRouterContextMenu: { view: ControlContextMenu; props: NativeContextMenuProps };
    NitroRouterSegmented: { view: ControlSegmented; props: NativeSegmentedProps };
  }
}

/** The theme's primary colour as the controls' tint, or -1 for the platform's own accent. */
export function useControlTint(): number {
  const primary = useOptionalTheme()?.colors.primary;
  return primary === undefined ? -1 : processColor(primary);
}

// What nitrogen's generated binding does; importing that CommonJS file would bundle it into dist.
const create = <T>(name: string) => new (NitroModules.getHybridClass(`nitrorouter.${name}`) as new () => T)();

/** Every prop is a plain native property of the same name. */
function setters<Props extends object>(keys: readonly (keyof Props & string)[]) {
  return Object.fromEntries(
    keys.map((key) => [
      key,
      (view: Record<string, unknown>, value: unknown) => {
        view[key] = value;
      },
    ]),
  );
}

export const NativeButton = registerView("NitroRouterButton", () => create<ControlButton>("ControlButton"), {
  ...viewPropsSetters,
  ...setters<NativeButtonProps>([
    "title",
    "icon",
    "iconOnly",
    "role",
    "size",
    "variant",
    "disabled",
    "loading",
    "tintColor",
    "menu",
    "onPress",
    "onPressIn",
    "onMenuOpen",
    "onMenuSelect",
  ]),
} as never);

export const NativeContextMenu = registerView(
  "NitroRouterContextMenu",
  () => create<ControlContextMenu>("ControlContextMenu"),
  { ...viewPropsSetters, ...setters<NativeContextMenuProps>(["menu", "onMenuOpen", "onMenuSelect"]) } as never,
);

export const NativeSegmented = registerView(
  "NitroRouterSegmented",
  () => create<ControlSegmented>("ControlSegmented"),
  {
    ...viewPropsSetters,
    ...setters<NativeSegmentedProps>(["segments", "selectedIndex", "disabled", "tintColor", "onChange"]),
  } as never,
);
