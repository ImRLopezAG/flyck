import { defineTheme } from "nitro-router";

// System colours on each platform, so light and dark mode come for free.
const colors = {
  primary: { ios: "systemBlue", android: "#0B57D0" },
  background: { ios: "systemBackground", android: "surface" },
  card: { ios: "systemGray5", android: "surfaceContainerHigh" },
  text: { ios: "label", android: "onSurface" },
  border: { ios: "separator", android: "outlineVariant" },
  notification: { ios: "systemRed", android: "error" },
};

export default defineTheme({ light: colors, dark: colors });
