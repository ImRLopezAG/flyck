import { defineTheme } from "flyck";
import { colorsFor } from "./generated/registry-lab/palette";

function scheme(mode: "light" | "dark") {
  const colors = colorsFor("zinc", mode);
  return {
    primary: colors.primary,
    background: colors.background,
    card: colors.card,
    text: colors.foreground,
    border: colors.border,
    notification: colors.destructive,
  };
}
export default defineTheme({ light: scheme("light"), dark: scheme("dark") });
