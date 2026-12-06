import { Platform } from "nitro-ui-core";
import { processColor, type ColorValue, type SharedViewProps } from "nitro-ui-renderer";
import type { ReactNode } from "react";
import { NativeIcon, useControlTint } from "./base/controls";

/**
 * An icon per platform: an SF Symbol name on iOS, a drawable resource name (such as a Material
 * Symbol vector) on Android. The drawable is looked up by name, so a release build that shrinks
 * resources needs it listed in a `tools:keep` resource file.
 */
export interface PlatformIcon {
  ios?: string;
  android?: string;
}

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

/** The platform's name for an icon, or undefined when it has none. */
export function iconName(icon: string | PlatformIcon | undefined): string | undefined {
  if (icon === undefined || typeof icon === "string") return icon;
  return Platform.OS === "ios" ? icon.ios : icon.android;
}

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
