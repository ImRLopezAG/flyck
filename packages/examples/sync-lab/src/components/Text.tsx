import type { ComponentProps } from "react";
import { useTheme } from "nitro-router";
import { Text as NativeText } from "nitro-ui-renderer";

/** Text in the theme's text colour, so it reads in light and dark, unless it sets its own colour. */
export function Text({ color, ...props }: ComponentProps<typeof NativeText>) {
  const { colors } = useTheme();
  return <NativeText color={color ?? colors.text} {...props} />;
}
