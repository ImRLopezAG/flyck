import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useColorScheme } from "nitro-ui-renderer";
import { colorsFor, type Mode, type Palette } from "./palette";

const Theme = createContext<{ palette: Palette; mode?: Mode | undefined }>({ palette: "neutral" });

export function ThemeProvider({
  palette = "neutral",
  mode,
  children,
}: {
  palette?: Palette;
  mode?: Mode;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ palette, mode }), [palette, mode]);
  return <Theme.Provider value={value}>{children}</Theme.Provider>;
}

export function useResolvedTheme() {
  const { palette, mode } = useContext(Theme);
  const scheme = useColorScheme();
  const resolved = mode ?? (scheme === "dark" ? "dark" : "light");
  return { palette, mode: resolved } as const;
}

export function useColors() {
  const { palette, mode } = useResolvedTheme();
  return useMemo(() => colorsFor(palette, mode), [palette, mode]);
}
