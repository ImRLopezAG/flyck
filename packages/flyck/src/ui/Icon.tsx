import { Platform } from "nitro-ui-core";
import { iconName, type PlatformIcon } from "../navigation/icon";
import { processColor, type ColorValue, type SharedViewProps } from "nitro-ui-renderer";
import type { ReactNode } from "react";
import { NativeIcon, useControlTint } from "./base/controls";

export { iconName, type PlatformIcon };

/** Props for an {@link Icon}. */
export type IconProps = Omit<SharedViewProps, "children"> & {
  /** One name for both platforms, or a name per platform. */
  icon: string | PlatformIcon;
  /** The icon's width and height in points; defaults to 24. */
  size?: number;
  /** Defaults to the theme's primary colour, or the platform's label colour without a theme. */
  color?: ColorValue;
  /** What VoiceOver and TalkBack read; without it the icon is decoration they skip. */
  accessibilityLabel?: string;
};

/** A symbol image: an SF Symbol in a UIImageView on iOS, a drawable in an ImageView on Android. */
export function Icon(props: IconProps): ReactNode {
  const { icon, size, color, layout, accessibilityLabel, ...view } = props;
  const theme = useControlTint();
  const side = size ?? 24;
  return (
    <NativeIcon
      {...view}
      layout={{ width: side, height: side, ...layout }}
      name={iconName(icon) ?? ""}
      size={side}
      tintColor={color === undefined ? theme : processColor(color)}
      accessibilityLabel={accessibilityLabel ?? ""}
    />
  );
}
