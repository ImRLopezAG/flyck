import { defineTheme } from "nitro-router";

// System colours on each platform, so light and dark mode come for free; the accent is the app's own.
// On Android the accent seeds the Material scheme every control and surface role comes from.
export default defineTheme({
  light: {
    primary: { ios: "systemIndigo", android: "#5856D6" },
    background: { ios: "systemGroupedBackground", android: "surface" },
    card: { ios: "secondarySystemGroupedBackground", android: "surfaceContainer" },
    text: { ios: "label", android: "onSurface" },
    border: { ios: "separator", android: "outlineVariant" },
    notification: { ios: "systemRed", android: "error" },
  },
  dark: {
    primary: { ios: "systemIndigo", android: "#5856D6" },
    background: { ios: "systemGroupedBackground", android: "surface" },
    card: { ios: "secondarySystemGroupedBackground", android: "surfaceContainer" },
    text: { ios: "label", android: "onSurface" },
    border: { ios: "separator", android: "outlineVariant" },
    notification: { ios: "systemRed", android: "error" },
  },
  tokens: { spacing: { sm: 8, md: 12, lg: 20 }, radius: { card: 14 } },
});
