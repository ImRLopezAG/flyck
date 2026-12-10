// The composer's round button: a microphone while the field is empty, and send once it has text.

export type ComposerAction = "mic" | "send";

/** What the round button does for the field's text. Spaces and new lines alone don't send. */
export const composerAction = (text: string): ComposerAction => (text.trim() === "" ? "mic" : "send");

/** The pill's height for a measured text height: one line at rest, growing to `max`, then scrolling. */
export function composerHeight(
  textHeight: number,
  { min, max, padding }: { min: number; max: number; padding: number },
) {
  return Math.min(max, Math.max(min, Math.ceil(textHeight) + padding));
}

/**
 * The width the field's text wraps at: the window less the bar's padding and the buttons beside
 * the field. The camera hides while there is text, which gives the field its room.
 */
export function composerTextWidth(windowWidth: number, action: ComposerAction) {
  const bar = 2 * 8;
  const plus = 36 + 6;
  const field = 14 + 34;
  const camera = action === "mic" ? 36 + 4 : 0;
  const round = 6 + 38;
  return windowWidth - bar - plus - field - camera - round;
}
