import { defineTheme } from "nitro-router";

// System colours per platform: UIKit's on iOS, Material roles on Android, so both follow dark mode.
const colors = {
  primary: { ios: "systemBlue", android: "primary" },
  background: { ios: "systemBackground", android: "surface" },
  // The list screen and its bar use this grouped grey on iOS, which is what Reminders does.
  card: { ios: "systemGroupedBackground", android: "surface" },
  text: { ios: "label", android: "onSurface" },
  border: { ios: "separator", android: "outlineVariant" },
  notification: { ios: "systemRed", android: "error" },
};

export default defineTheme({
  light: colors,
  dark: colors,
  android: { dynamicColor: true },
});
