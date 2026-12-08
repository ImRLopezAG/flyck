import { Platform } from "nitro-ui-core";
import * as renderer from "nitro-ui-renderer";
import { Appearance } from "nitro-ui-renderer";
// capabilities — begin
import { gateCapability } from "../capabilities/gate";
import { provideNitroModule } from "../capabilities/define";

provideNitroModule("nitro-ui-renderer", renderer);

type DefaultText = {
  setDefaultTextColor(color: string | number | undefined): void;
  setDefaultFontSize(size: number): void;
};
/** The renderer's default text setters, or undefined when the installed renderer lacks them. */
const defaultText = (): DefaultText | undefined =>
  gateCapability("defaultTextStyle") ? (renderer as unknown as DefaultText) : undefined;
// capabilities — end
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
/** About two seconds of frames before giving up on a scheme that never becomes known. */
const MAX_RETRIES = 120;

export function connectDefaultTextColor(): () => void {
  const text = defaultText();
  if (text === undefined) return () => {};
  const { setDefaultTextColor } = text;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let attempts = 0;
  const apply = () => {
    // One retry chain at a time, however many reports arrive while it waits.
    clearTimeout(retry);
    retry = undefined;
    try {
      const theme = hasTheme() ? getTheme() : undefined;
      setDefaultTextColor(theme?.colors.text ?? platformTextColor(Appearance.getColorScheme() === "dark"));
      attempts = 0;
    } catch (error) {
      // The scheme is unknown until the first window exists; try again once it may, for a while.
      if (++attempts <= MAX_RETRIES) retry = setTimeout(apply, 16);
      else console.error("flyck: could not set the default text colour.", error);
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
  const text = defaultText();
  if (text === undefined) return () => {};
  const { setDefaultFontSize } = text;
  const apply = () => setDefaultFontSize(BODY_SIZE * getAccessibility().fontScale);
  apply();
  return subscribeAccessibility(apply);
}
