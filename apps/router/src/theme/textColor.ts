import { Platform } from "nitro-ui-core";
import { Appearance, setDefaultFontSize, setDefaultTextColor } from "nitro-ui-renderer";
import { getAccessibility, subscribeAccessibility } from "../a11y/state";
import { nativeControlPalette, nativeSystemColors } from "./native";
import { getTheme, hasTheme, subscribeTheme } from "./useTheme";

/** The platform's own text colour for a scheme: iOS's `label`, Android's `onSurface`. */
function platformTextColor(dark: boolean): string | number {
  const native = Platform.OS === "ios" ? nativeSystemColors(["label"], dark)?.[0] : nativeControlPalette(dark)?.[2];
  return native ?? (dark ? "#FFFFFF" : "#000000");
}

/**
 * Gives every `Text` without a colour of its own the theme's text colour, or the platform's text
 * colour without a theme, and keeps it in step with the colour scheme. Apps need no themed text
 * wrapper for dark mode.
 */
export function connectDefaultTextColor(): () => void {
  let retry: ReturnType<typeof setTimeout> | undefined;
  const apply = () => {
    try {
      const theme = hasTheme() ? getTheme() : undefined;
      setDefaultTextColor(theme?.colors.text ?? platformTextColor(Appearance.getColorScheme() === "dark"));
    } catch {
      // The scheme is unknown until the first window exists; try again once it may.
      retry = setTimeout(apply, 16);
    }
  };
  apply();
  const stop = hasTheme()
    ? subscribeTheme(apply)
    : (() => {
        const subscription = Appearance.addOnColorSchemeChangedListener(apply);
        return () => subscription.remove();
      })();
  return () => {
    clearTimeout(retry);
    stop();
  };
}

/** Body text's size at the default text size, in points. */
const BODY_SIZE = 17;

/**
 * Gives every `Text` without a font size of its own body text's size at the system text size, so
 * default text follows Dynamic Type as body text does natively. Android scales text itself.
 */
export function connectDefaultFontSize(): () => void {
  if (Platform.OS !== "ios") return () => {};
  const apply = () => setDefaultFontSize(BODY_SIZE * getAccessibility().fontScale);
  apply();
  return subscribeAccessibility(apply);
}
