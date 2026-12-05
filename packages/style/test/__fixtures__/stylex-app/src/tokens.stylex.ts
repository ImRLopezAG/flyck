import * as stylex from "@stylexjs/stylex";

export const colors = stylex.defineVars({
  card: { default: "#fafafa", "@media (prefers-color-scheme: dark)": "#18181b" },
  accent: "#4f46e5",
});

export const red = stylex.createTheme(colors, { accent: "#ef4444" });
