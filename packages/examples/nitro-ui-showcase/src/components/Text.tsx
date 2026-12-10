import { Text as RendererText, useColorScheme, type TextProps } from "nitro-ui-renderer";

/** Text that is black in light mode and white in dark mode, unless `color` is set. */
export function Text(props: TextProps) {
  const colorScheme = useColorScheme();
  return <RendererText color={colorScheme === "dark" ? "white" : "black"} {...props} />;
}
