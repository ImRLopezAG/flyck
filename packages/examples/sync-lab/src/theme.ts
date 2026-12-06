import { defineTheme } from "nitro-router";

// System colours per platform: UIKit's on iOS, Material roles on Android, so both follow dark mode.
const colors = {
  // A green Android accent shows the Material scheme seeded from it, not the stock purple.
  primary: { ios: "systemBlue", android: "#2E7D32" },
  background: { ios: "systemGroupedBackground", android: "surface" },
  card: { ios: "secondarySystemGroupedBackground", android: "surfaceContainer" },
  text: { ios: "label", android: "onSurface" },
  border: { ios: "separator", android: "outlineVariant" },
  notification: { ios: "systemRed", android: "error" },
};

export default defineTheme({
  light: colors,
  dark: colors,
  android: { dynamicColor: false },
  tokens: { spacing: { sm: 8, md: 12, lg: 20 }, radius: { card: 12 } },
});
