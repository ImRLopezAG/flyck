import { defineTheme } from "nitro-router";

// System colours per platform: UIKit's on iOS, Material roles on Android, so both follow dark mode.
const colors = {
  primary: { ios: "systemBlue", android: "primary" },
  background: { ios: "systemGroupedBackground", android: "surface" },
  card: { ios: "secondarySystemGroupedBackground", android: "surfaceContainer" },
  text: { ios: "label", android: "onSurface" },
  border: { ios: "separator", android: "outlineVariant" },
  notification: { ios: "systemRed", android: "error" },
};

export default defineTheme({
  light: colors,
  dark: colors,
  // Android takes every colour from the wallpaper's palette, as the system Settings app does.
  // Before Android 12 there is no wallpaper palette; this seed gives the app its own tonal palette instead.
  android: { dynamicColor: true, fallbackSeed: "#4f6f8f" },
  tokens: { spacing: { sm: 8, md: 12, lg: 20 }, radius: { card: 12 } },
});
