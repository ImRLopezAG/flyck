import { Android, type HybridObject } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/AndroidBadge";
export * from "#nitro/AndroidCard";
export * from "#nitro/AndroidChip";
export * from "#nitro/AndroidCheckbox";
export * from "#nitro/AndroidRadioButton";
export * from "#nitro/AndroidFab";
export * from "#nitro/AndroidTooltip";
export * from "#nitro/AndroidToggleButton";
export * from "#nitro/AndroidSplitButton";
export * from "#nitro/AndroidCarousel";
export * from "#nitro/AndroidSnackbar";

// Colours are 0xRRGGBBAA; -1 keeps the Material 3 default for that role.

/** A Material 3 badge: a small dot without text, a pill with it. */
@Android({ language: "kotlin", implementation: { className: "HybridAndroidBadge" } })
export declare class AndroidBadge extends View {
  public constructor();
  text: string;
  containerColor: number;
  contentColor: number;
}

/**
 * A MaterialCardView whose children Yoga lays out. `variant` is `elevated`, `filled`, `outlined`
 * or `surface` (a flat Material surface).
 */
@Android({ language: "kotlin", implementation: { className: "HybridAndroidCard" } })
export declare class AndroidCard extends View {
  public constructor();
  variant: string;
  containerColor: number;
  strokeColor: number;
  /** Corner radius in dp; -1 for the variant's own. */
  shapeRadius: number;
  /** Shadow elevation in dp; -1 for the variant's own. */
  shadowElevation: number;
  /** Shows a ripple and calls `onPress` on a tap. */
  pressable: boolean;
  onPress?: () => void;
}

/** A Material Chip. `chipStyle` is `assist`, `filter`, `input` or `suggestion`. */
@Android({ language: "kotlin", implementation: { className: "HybridAndroidChip" } })
export declare class AndroidChip extends View {
  public constructor();
  text: string;
  /** A drawable resource name. */
  icon: string;
  chipStyle: string;
  selected: boolean;
  closable: boolean;
  disabled: boolean;
  containerColor: number;
  /** The selected colour of a filter chip. */
  tintColor: number;
  /** Corner radius in dp; -1 for Material's own. */
  shapeRadius: number;
  onPress?: () => void;
  onClose?: () => void;
}

/** A MaterialCheckBox with its label. */
@Android({ language: "kotlin", implementation: { className: "HybridAndroidCheckbox" } })
export declare class AndroidCheckbox extends View {
  public constructor();
  checked: boolean;
  label: string;
  disabled: boolean;
  tintColor: number;
  onChange?: (checked: boolean) => void;
}

/** A MaterialRadioButton with its label. */
@Android({ language: "kotlin", implementation: { className: "HybridAndroidRadioButton" } })
export declare class AndroidRadioButton extends View {
  public constructor();
  selected: boolean;
  label: string;
  disabled: boolean;
  tintColor: number;
  onPress?: () => void;
}

/**
 * A FloatingActionButton, or an ExtendedFloatingActionButton when it has `text`. `size` is
 * `small`, `normal` or `large`.
 */
@Android({ language: "kotlin", implementation: { className: "HybridAndroidFab" } })
export declare class AndroidFab extends View {
  public constructor();
  /** A drawable resource name. */
  icon: string;
  text: string;
  /** What TalkBack reads; the text when empty. */
  label: string;
  size: string;
  containerColor: number;
  contentColor: number;
  onPress?: () => void;
}

/** Shows `text` as the platform tooltip when its children are long-pressed. */
@Android({ language: "kotlin", implementation: { className: "HybridAndroidTooltip" } })
export declare class AndroidTooltip extends View {
  public constructor();
  text: string;
}

/** A checkable MaterialButton. */
@Android({ language: "kotlin", implementation: { className: "HybridAndroidToggleButton" } })
export declare class AndroidToggleButton extends View {
  public constructor();
  title: string;
  /** A drawable resource name. */
  icon: string;
  checked: boolean;
  disabled: boolean;
  tintColor: number;
  onChange?: (checked: boolean) => void;
}

/** A MaterialSplitButton: a leading action and a trailing chevron that opens `menu`. */
@Android({ language: "kotlin", implementation: { className: "HybridAndroidSplitButton" } })
export declare class AndroidSplitButton extends View {
  public constructor();
  title: string;
  /** A drawable resource name. */
  icon: string;
  menu: string[];
  disabled: boolean;
  tintColor: number;
  onPress?: () => void;
  onMenuSelect?: (index: number) => void;
}

/** One item of a carousel. */
export interface AndroidCarouselItem {
  title: string;
  color: number;
  /** A drawable resource name, drawn centred. */
  icon: string;
}

/**
 * A RecyclerView with Material's CarouselLayoutManager. `strategy` is `multiBrowse`, `hero` or
 * `uncontained`.
 */
@Android({ language: "kotlin", implementation: { className: "HybridAndroidCarousel" } })
export declare class AndroidCarousel extends View {
  public constructor();
  items: AndroidCarouselItem[];
  strategy: string;
  /** The width of a large item in dp. */
  itemWidth: number;
  /** Corner radius in dp; -1 for Material's own. */
  shapeRadius: number;
  onItemPress?: (index: number) => void;
}

/** Shows Material snackbars at the bottom of the current activity. */
@Android({ language: "kotlin", implementation: { className: "HybridAndroidSnackbar" } })
export declare class AndroidSnackbar extends HybridObject {
  public constructor();
  /** Calls `onResult` once with true when the action was tapped, false when it was dismissed. */
  show(
    message: string,
    action: string,
    longDuration: boolean,
    actionColor: number,
    onResult: (actioned: boolean) => void,
  ): void;
}
