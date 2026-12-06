import type { ComponentProps } from "react";
import { Platform } from "nitro-ui-core";
import { Text as NativeText, useColorScheme } from "nitro-ui-renderer";

/** The platform's label colour for each scheme, since this app has no theme. */
const LABEL = {
  ios: { light: "#000000", dark: "#FFFFFF" },
  android: { light: "#1D1B20", dark: "#E6E0E9" },
} as const;

/** Text in the system's label colour, so it reads in light and dark, unless it sets its own colour. */
export function Text({ color, ...props }: ComponentProps<typeof NativeText>) {
  const scheme = useColorScheme() === "dark" ? "dark" : "light";
  return <NativeText color={color ?? LABEL[Platform.OS === "android" ? "android" : "ios"][scheme]} {...props} />;
}
