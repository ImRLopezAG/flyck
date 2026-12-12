import { Platform } from "nitro-ui-core";
import { View, type SharedViewProps } from "nitro-ui-renderer";
import type { ReactNode } from "react";
import { rgba, useMaterialTheme } from "./base/materialTheme";
import { useStableCallback } from "./base/controlled";
import { NativeChip } from "./android/native";
import { Button } from "./Button";

/** Props a chip has on both platforms. */
export interface ChipOptions {
  label: string;
  /**
   * Material 3's chip kinds, which iOS draws as small bordered buttons: a `filter` chip shows `selected`
   * (tinted with a checkmark on iOS) and an `input` chip usually has `onClose`. Defaults to `assist`.
   */
  variant?: "assist" | "filter" | "input" | "suggestion";
  /** An SF Symbol name on iOS, a drawable resource name on Android. */
  icon?: string;
  selected?: boolean;
  onPress?: () => void;
  /** Shows a close button: an `xmark` button after the chip on iOS, the chip's close icon on Android. */
  onClose?: () => void;
  disabled?: boolean;
}

/** Android options; they win over the shared props. */
export interface AndroidChipOptions extends Partial<ChipOptions> {
  containerColor?: string;
  /** Corner radius in dp; the MaterialTheme's small shape by default. */
  radius?: number;
}

/** Props for a {@link Chip}; `ios` and `android` win over the shared props. */
export type ChipProps = Omit<SharedViewProps, "children"> &
  ChipOptions & { ios?: Partial<ChipOptions>; android?: AndroidChipOptions };

/**
 * A compact choice, filter or tag: a small bordered UIButton on iOS (gray, or tinted while a
 * filter is selected) and a Material Chip on Android.
 */
export function Chip(props: ChipProps): ReactNode {
  const { ios, android, ...shared } = props;
  if (Platform.OS === "android") return <MaterialChip {...shared} {...android} />;
  return <CapsuleChip {...shared} {...ios} />;
}

function CapsuleChip(props: Omit<SharedViewProps, "children"> & ChipOptions): ReactNode {
  const { label, variant, icon, selected, onPress, onClose, disabled, layout, ...view } = props;
  const on = variant === "filter" && selected === true;
  const button = (
    <Button
      {...(onClose === undefined ? { ...view, ...(layout === undefined ? {} : { layout }) } : {})}
      title={label}
      size="small"
      ios={{ variant: on ? "tinted" : "bordered" }}
      disabled={disabled === true}
      {...(on && icon === undefined ? { icon: "checkmark" } : icon === undefined ? {} : { icon })}
      {...(onPress === undefined ? {} : { onPress })}
    />
  );
  if (onClose === undefined) return button;
  return (
    <View {...view} layout={{ flexDirection: "row", alignItems: "center", gap: 2, ...layout }}>
      {button}
      <Button
        title={`Remove ${label}`}
        icon="xmark.circle.fill"
        iconOnly
        size="small"
        ios={{ variant: "plain" }}
        disabled={disabled === true}
        onPress={onClose}
      />
    </View>
  );
}

/** Props for a {@link MaterialChip}, `@flyck/ui/android`'s Chip. */
export interface MaterialChipProps extends Omit<SharedViewProps, "children"> {
  label: string;
  /** Defaults to `assist`. A `filter` chip shows `selected`. */
  variant?: "assist" | "filter" | "input" | "suggestion";
  /** A drawable resource name. */
  icon?: string;
  selected?: boolean;
  /** Shows a close icon; `input` chips always have one. */
  onClose?: () => void;
  onPress?: () => void;
  disabled?: boolean;
  containerColor?: string;
  /** Corner radius in dp; the MaterialTheme's small shape by default. */
  radius?: number;
}

/** A Material Chip. */
export function MaterialChip(props: MaterialChipProps): ReactNode {
  const { label, variant, icon, selected, onClose, onPress, disabled, containerColor, radius, ...view } = props;
  const theme = useMaterialTheme();
  return (
    <NativeChip
      {...view}
      text={label}
      chipStyle={variant ?? "assist"}
      icon={icon ?? ""}
      selected={selected === true}
      closable={onClose !== undefined}
      disabled={disabled === true}
      containerColor={rgba(containerColor ?? theme.colors.surfaceContainer)}
      tintColor={rgba(theme.colors.secondaryContainer ?? theme.colors.primary)}
      shapeRadius={radius ?? theme.shapes.small ?? -1}
      onPress={useStableCallback(onPress)}
      onClose={useStableCallback(onClose)}
    />
  );
}
