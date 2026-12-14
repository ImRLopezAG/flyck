// Tailwind v4 sRGB stops used by the New York semantic roles.
export const palettes = {
  neutral: {
    50: "#fafafa",
    100: "#f5f5f5",
    200: "#e5e5e5",
    400: "#a1a1a1",
    500: "#737373",
    800: "#262626",
    900: "#171717",
    950: "#0a0a0a",
  },
  zinc: {
    50: "#fafafa",
    100: "#f4f4f5",
    200: "#e4e4e7",
    400: "#9f9fa9",
    500: "#71717b",
    800: "#27272a",
    900: "#18181b",
    950: "#09090b",
  },
  slate: {
    50: "#f8fafc",
    100: "#f1f5f9",
    200: "#e2e8f0",
    400: "#90a1b9",
    500: "#62748e",
    800: "#1d293d",
    900: "#0f172b",
    950: "#020618",
  },
  gray: {
    50: "#f9fafb",
    100: "#f3f4f6",
    200: "#e5e7eb",
    400: "#99a1af",
    500: "#6a7282",
    800: "#1e2939",
    900: "#101828",
    950: "#030712",
  },
  stone: {
    50: "#fafaf9",
    100: "#f5f5f4",
    200: "#e7e5e4",
    400: "#a6a09b",
    500: "#79716b",
    800: "#292524",
    900: "#1c1917",
    950: "#0c0a09",
  },
};
export type Palette = keyof typeof palettes;
export type Mode = "light" | "dark";

export function colorsFor(palette: Palette, mode: Mode) {
  const scale = palettes[palette];
  const dark = mode === "dark";
  const background = dark ? scale[950] : "#ffffff";
  const foreground = dark ? scale[50] : scale[950];
  const card = dark ? scale[900] : background;
  const secondary = dark ? scale[800] : scale[100];
  const secondaryForeground = dark ? foreground : scale[900];
  const border = dark ? "#ffffff1a" : scale[200];
  const ring = dark ? scale[500] : scale[400];
  return {
    dark,
    background,
    foreground,
    card,
    cardForeground: foreground,
    popover: card,
    popoverForeground: foreground,
    primary: dark ? scale[200] : scale[900],
    primaryForeground: dark ? scale[900] : scale[50],
    secondary,
    secondaryForeground,
    muted: secondary,
    mutedForeground: dark ? scale[400] : scale[500],
    accent: secondary,
    accentForeground: secondaryForeground,
    destructive: dark ? "#ff6467" : "#e7000b",
    border,
    input: dark ? "#ffffff26" : border,
    ring,
    sidebar: dark ? card : scale[50],
    sidebarForeground: foreground,
    sidebarAccent: secondary,
    sidebarAccentForeground: secondaryForeground,
    sidebarBorder: border,
    sidebarRing: ring,
    sidebarPrimary: dark ? "#1447e6" : scale[900],
    sidebarPrimaryForeground: scale[50],
  };
}
