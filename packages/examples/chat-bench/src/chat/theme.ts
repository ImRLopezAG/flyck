// The conversation's palettes, light and dark, as 0xRRGGBBAA. The outgoing bubble and the read
// ticks come from the app's teal accent (app/ui.tsx): a pale tint of it in light mode, a deep
// green-teal in dark mode. Incoming bubbles are white in light mode and a dark grey in dark mode.

export interface ChatPalette {
  accent: number;
  incoming: number;
  outgoing: number;
  text: number;
  meta: number;
  /** Ticks of a read message. */
  read: number;
  /** Ticks of a message sent but not read yet. */
  delivered: number;
  /** The mark on a message the server refused. */
  failed: number;
  bar: number;
  hairline: number;
  paper: number;
  wallpaperOpacity: number;
  daySeparator: number;
  dayText: number;
  secondary: number;
  voicePlay: number;
  shadow: number;
  link: number;
  codeBackground: number;
  field: number;
  fieldBorder: number;
  /** The round share button beside a photo. */
  mediaButton: number;
  mediaButtonIcon: number;
}

const light: ChatPalette = {
  accent: 0x1f9d8bff,
  incoming: 0xffffffff,
  outgoing: 0xd6f2ecff,
  text: 0x111b21ff,
  meta: 0x00000073,
  read: 0x1a8c7cff,
  delivered: 0x8696a0ff,
  failed: 0xe5484dff,
  bar: 0xf6f6f6ff,
  hairline: 0x0000002e,
  paper: 0xece5daff,
  wallpaperOpacity: 1,
  daySeparator: 0xffffffe6,
  dayText: 0x54656fff,
  secondary: 0x8a8a8eff,
  voicePlay: 0x8696a0ff,
  shadow: 0x00000026,
  link: 0x0f7f70ff,
  codeBackground: 0x0000000f,
  field: 0xffffffff,
  fieldBorder: 0xd1d1d6ff,
  mediaButton: 0x0000002e,
  mediaButtonIcon: 0xffffffff,
};

const dark: ChatPalette = {
  accent: 0x22b3a0ff,
  incoming: 0x2a2a2dff,
  outgoing: 0x0f4d45ff,
  text: 0xe9edefff,
  meta: 0xffffff8c,
  read: 0x5ee0cdff,
  delivered: 0xffffff80,
  failed: 0xff6369ff,
  bar: 0x161618ff,
  hairline: 0xffffff24,
  paper: 0x0c0f10ff,
  wallpaperOpacity: 0.07,
  daySeparator: 0x232629f2,
  dayText: 0xa3abb0ff,
  secondary: 0x8e8e93ff,
  voicePlay: 0xb7c0c5ff,
  shadow: 0x00000066,
  link: 0x63e3d0ff,
  codeBackground: 0xffffff1a,
  field: 0x2c2c2eff,
  fieldBorder: 0x3a3a3cff,
  mediaButton: 0xffffff2e,
  mediaButtonIcon: 0xffffffff,
};

export const palettes = { light, dark } as const;
export type ColorScheme = keyof typeof palettes;

export const paletteFor = (scheme: string | undefined): ChatPalette => (scheme === "dark" ? dark : light);
