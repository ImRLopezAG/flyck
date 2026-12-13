// The Material colour roles and shapes the Android renderings use. Shared components read them on
// Android too, so a MaterialTheme (or, without one, the app theme) styles them the same way.
import { processColor } from "nitro-ui-renderer";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useOptionalTheme } from "flyck/kit";

/** A colour string or 0xRRGGBBAA number, or -1 for the Material default. */
export const rgba = (color: string | number | undefined) =>
  color === undefined ? -1 : typeof color === "number" ? color : processColor(color);

/** The Material 3 colour roles {@link MaterialTheme} sets. Unset roles keep Material's own. */
export interface MaterialColors {
  primary?: string | number;
  secondaryContainer?: string | number;
  surface?: string | number;
  surfaceContainer?: string | number;
  onSurface?: string | number;
  outline?: string | number;
  error?: string | number;
}

/** Corner radii in dp: small for chips, medium for cards, large for sheets and carousel items. */
export interface MaterialShapes {
  small?: number;
  medium?: number;
  large?: number;
}

/** What {@link useMaterialTheme} returns. */
export interface MaterialThemeValue {
  colors: MaterialColors;
  shapes: MaterialShapes;
}

const MaterialThemeContext = createContext<MaterialThemeValue | undefined>(undefined);

/** The app theme's colours as Material roles; empty without an app theme. */
function useAppMaterialTheme(): MaterialThemeValue {
  const theme = useOptionalTheme();
  return useMemo(() => {
    if (theme === undefined) return { colors: {}, shapes: {} };
    const { primary, card, background, text, border, notification } = theme.colors;
    return {
      colors: {
        primary,
        surface: background,
        surfaceContainer: card,
        onSurface: text,
        outline: border,
        error: notification,
      },
      shapes: {},
    };
  }, [theme]);
}

/** The Material colours and shapes in effect: the nearest MaterialTheme's, else the app theme's. */
export function useMaterialTheme(): MaterialThemeValue {
  const app = useAppMaterialTheme();
  return useContext(MaterialThemeContext) ?? app;
}

/** Props for {@link MaterialTheme}. */
export interface MaterialThemeProps {
  colors?: MaterialColors;
  shapes?: MaterialShapes;
  children?: ReactNode;
}

/**
 * Sets Material colour roles and shapes for the Android components inside it. Anything it leaves
 * out comes from the enclosing MaterialTheme, or from the app theme (`useTheme()`).
 */
export function MaterialTheme(props: MaterialThemeProps): ReactNode {
  const outer = useMaterialTheme();
  const value = useMemo(
    () => ({
      colors: { ...outer.colors, ...props.colors },
      shapes: { ...outer.shapes, ...props.shapes },
    }),
    [outer, props.colors, props.shapes],
  );
  return <MaterialThemeContext.Provider value={value}>{props.children}</MaterialThemeContext.Provider>;
}
