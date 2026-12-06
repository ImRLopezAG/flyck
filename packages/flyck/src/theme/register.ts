import { defineExtension } from "../extensions";
import {
  controlPalette,
  getTheme,
  materialSeed,
  registerTheme,
  useOptionalTheme,
  useTheme,
  setColorScheme,
  getColorSchemePreference,
} from "./useTheme";
import { createNativeThemeHost } from "./native";
import { connectThemeStyles, themeVariables } from "./styles";
import { connectDefaultFontSize, connectDefaultTextColor } from "./textColor";

defineExtension({
  name: "@flyck/style",
  registerKeys: ["theme"],
  services: {
    controlPalette,
    getTheme,
    materialSeed,
    useOptionalTheme,
    registerTheme,
    createNativeThemeHost,
    connectThemeStyles,
    themeVariables,
    useTheme,
    setColorScheme,
    getColorSchemePreference,
  },
  bootstrap({ theme, platform }) {
    if (theme !== undefined) {
      registerTheme(theme, platform, createNativeThemeHost());
      connectThemeStyles();
    }
    connectDefaultTextColor();
    connectDefaultFontSize();
  },
});
