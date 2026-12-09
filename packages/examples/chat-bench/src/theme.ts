import { defineTheme } from "flyck";

// System colours on each platform, so the tabs, lists and settings follow light and dark mode.
// The accent is the app's teal, which tints bar buttons, controls and the tab bar. The conversation keeps its own palette in chat/theme.ts.
const scheme = {
  primary: "#1F9D8B",
  background: { ios: "systemGroupedBackground", android: "surface" },
  card: { ios: "secondarySystemGroupedBackground", android: "surfaceContainer" },
  text: { ios: "label", android: "onSurface" },
  border: { ios: "separator", android: "outlineVariant" },
  notification: { ios: "systemRed", android: "error" },
} as const;

export default defineTheme({ light: scheme, dark: scheme });
