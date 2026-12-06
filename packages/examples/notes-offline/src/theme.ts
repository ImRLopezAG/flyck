import { defineTheme } from "nitro-router";

// System colours per platform: UIKit's on iOS, Material roles on Android, so both follow dark mode.
// The editor reads on the plain background, as Apple Notes and Keep do; lists paint the grouped one themselves.
const colors = {
  primary: { ios: "systemYellow", android: "primary" },
  background: { ios: "systemBackground", android: "surface" },
  // The list screen and its bar use this grouped grey; the editor uses `background`.
  card: { ios: "systemGroupedBackground", android: "surface" },
  text: { ios: "label", android: "onSurface" },
  border: { ios: "separator", android: "outlineVariant" },
  notification: { ios: "systemRed", android: "error" },
};

export default defineTheme({
  light: colors,
  dark: colors,
  android: { dynamicColor: true },
  tokens: { spacing: { sm: 8, md: 12, lg: 20 }, radius: { card: 12 } },
});
