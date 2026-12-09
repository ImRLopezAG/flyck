// Row geometry. Every row's height is known before it is shown: fixed parts come from these
// constants, and text heights from the native TextMetrics module. The list then lays out exact
// sizes and never estimates (see patches/README.md, "exact item sizes").

export const FONT_SIZE = 17;
/** Message text sizes for Settings › Appearance › Font size; medium is the benchmark's. */
export const FONT_SIZES = { small: 15, medium: FONT_SIZE, large: 20 } as const;
export type FontSizeChoice = keyof typeof FONT_SIZES;
export const META_FONT_SIZE = 11;
export const ROW_SIDE = 14;
/** The bubble tail beside a group's first bubble, inside the row's side padding. */
export const TAIL_WIDTH = 8;
export const PHOTO_WIDTH = 250;
export const PHOTO_INSET = 3;
export const VOICE_WIDTH = 262;
export const VOICE_HEIGHT = 54;
export const DAY_HEIGHT = 40;
/** The round share button beside a photo; it sits inside the photo row's height. */
export const SHARE_BUTTON = 32;
export const TEXT_PADDING = { top: 6, bottom: 7, side: 9 } as const;
export const CAPTION_PADDING = { top: 5, bottom: 4, side: 6 } as const;

/** Space above a bubble: more when it starts a group of messages from one person. */
export const rowGap = (first: boolean) => (first ? 6 : 2);

export interface ChatLayout {
  /** Widest a bubble may be. */
  bubbleMax: number;
  /** Wrapping width of a text message. */
  textWidth: number;
  /** Wrapping width of a photo caption. */
  captionWidth: number;
  /** The messages' text size, which their measured heights depend on. */
  fontSize: number;
}

export function chatLayout(windowWidth: number, fontSize: number = FONT_SIZE): ChatLayout {
  const bubbleMax = Math.floor(0.8 * (windowWidth - 2 * ROW_SIDE));
  return {
    fontSize,
    bubbleMax,
    textWidth: bubbleMax - 2 * TEXT_PADDING.side,
    captionWidth: PHOTO_WIDTH - 2 * CAPTION_PADDING.side,
  };
}

/** Drawn height of a photo of `width` x `height` pixels. */
export const photoHeight = (width: number, height: number) => Math.round((PHOTO_WIDTH * height) / width);

export const textRowHeight = (first: boolean, text: number) =>
  rowGap(first) + TEXT_PADDING.top + text + TEXT_PADDING.bottom;

export const photoRowHeight = (first: boolean, photo: number, caption: number | undefined) =>
  rowGap(first) +
  2 * PHOTO_INSET +
  photo +
  (caption === undefined ? 0 : CAPTION_PADDING.top + caption + CAPTION_PADDING.bottom);

export const voiceRowHeight = (first: boolean) => rowGap(first) + VOICE_HEIGHT;
