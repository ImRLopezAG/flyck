import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/ControlButton";
export * from "#nitro/ControlContextMenu";
export * from "#nitro/ControlSegmented";

/** One entry of a native menu. */
export interface ControlMenuAction {
  title: string;
  /** An SF Symbol name on iOS, a drawable resource name on Android. */
  icon?: string;
  destructive?: boolean;
  disabled?: boolean;
}

/**
 * A native button: a UIButton on iOS and a MaterialButton on Android. With `menu` entries it
 * opens them as a native menu instead of calling `onPress`.
 */
@iOS({ language: "swift", implementation: { className: "HybridControlButton" } })
@Android({ language: "kotlin", implementation: { className: "HybridControlButton" } })
export declare class ControlButton extends View {
  public constructor();
  title: string;
  icon?: string;
  /** Hides the title, showing the icon alone. */
  iconOnly: boolean;
  /** `normal`, `destructive` or `cancel`. */
  role: string;
  /** `small`, `medium` or `large`. */
  size: string;
  /** The platform's button style: `plain`, `bordered`, `prominent`, `glass` on iOS; `filled`, `tonal`, `outlined`, `text` on Android. */
  variant: string;
  disabled: boolean;
  loading: boolean;
  /** The accent colour as 0xRRGGBBAA, from the app theme's primary; -1 for the platform's own. */
  tintColor: number;
  menu: ControlMenuAction[];
  onPress?: () => void;
  /** Called on touch-down, before the press is released. */
  onPressIn?: () => void;
  /** Called when the menu opens. */
  onMenuOpen?: () => void;
  onMenuSelect?: (index: number) => void;
}

/** A view whose children open a native menu on long press. */
@iOS({ language: "swift", implementation: { className: "HybridControlContextMenu" } })
@Android({ language: "kotlin", implementation: { className: "HybridControlContextMenu" } })
export declare class ControlContextMenu extends View {
  public constructor();
  menu: ControlMenuAction[];
  onMenuOpen?: () => void;
  onMenuSelect?: (index: number) => void;
}

/** A row of mutually exclusive segments: a UISegmentedControl or a MaterialButtonToggleGroup. */
@iOS({ language: "swift", implementation: { className: "HybridControlSegmented" } })
@Android({ language: "kotlin", implementation: { className: "HybridControlSegmented" } })
export declare class ControlSegmented extends View {
  public constructor();
  segments: string[];
  selectedIndex: number;
  disabled: boolean;
  /** The accent colour as 0xRRGGBBAA, from the app theme's primary; -1 for the platform's own. */
  tintColor: number;
  onChange?: (index: number) => void;
}
