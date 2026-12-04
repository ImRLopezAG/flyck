import { View, type ColorValue, type ViewProps } from "nitro-ui-renderer";
import type { ReactNode } from "react";
import { useOptionalTheme } from "../theme/useTheme";

/** Props for a {@link Divider}. */
export type DividerProps = Omit<ViewProps, "children"> & {
  /** A vertical line between the children of a row; horizontal by default. */
  vertical?: boolean;
  /** Defaults to the theme's border colour. */
  color?: ColorValue;
};

/** The platform's separator grey without a theme. */
const SEPARATOR = "#8080804D";

/** A thin line between content, like SwiftUI's Divider and Material's HorizontalDivider. */
export function Divider({ vertical, color, layout, style, ...view }: DividerProps): ReactNode {
  const theme = useOptionalTheme();
  const fill = color ?? theme?.colors.border ?? SEPARATOR;
  const line =
    vertical === true ? { width: 1, alignSelf: "stretch" as const } : { height: 1, alignSelf: "stretch" as const };
  return <View {...view} layout={{ flexShrink: 0, ...line, ...layout }} style={{ background: fill, ...style }} />;
}
