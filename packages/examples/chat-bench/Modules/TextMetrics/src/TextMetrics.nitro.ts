import { Android, iOS, type HybridObject } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/TextMetrics";
export * from "#nitro/RichText";

/** A stretch of a message in one style. Links are drawn in the link colour, underlined. */
export interface RichRun {
  text: string;
  bold: boolean;
  italic: boolean;
  strike: boolean;
  /** Monospace on a tinted chip. */
  code: boolean;
  /** Where a tap goes. Empty for text that is not a link. */
  link: string;
}

/** A measured text's box, in points. */
export interface TextSize {
  width: number;
  height: number;
}

/**
 * Measures wrapped text the way NitroUI's `<Text>` lays it out (UILabel on iOS, TextView on
 * Android, regular system font), so list rows can declare exact heights before they are shown.
 * Rich text is measured by the same code that `RichText` draws it with.
 */
@iOS({ language: "swift", implementation: { className: "HybridTextMetrics" } })
@Android({ language: "kotlin", implementation: { className: "HybridTextMetrics" } })
export declare class TextMetrics extends HybridObject {
  public constructor();
  /** The window's width in points. */
  readonly windowWidth: number;
  /** The height, in points, of each text wrapped at `width` points in the `fontSize` regular system font. */
  heights(texts: string[], fontSize: number, width: number): number[];
  /**
   * The size, in points, of each rich text wrapped at `width` points, as `RichText` draws it:
   * its width is the widest line's, rounded up, and its height the lines'.
   */
  richSizes(texts: RichRun[][], fontSize: number, width: number): TextSize[];
  /**
   * Writes the `base64` bytes to a file of this name in the app's cache folder, and returns its
   * absolute path. (Base64 and not an ArrayBuffer: this module's Swift header can't expose one
   * next to NitroUIRenderer's.)
   */
  writeCacheFile(name: string, base64: string): string;
}

/**
 * A message's rich text: bold, italic, strikethrough, inline code and links, which open in the
 * in-app browser on iOS and the browser on Android. A UILabel on iOS and a TextView on Android,
 * set up like the measurement in `TextMetrics.richSizes`, so give it the size measured there.
 */
@iOS({ language: "swift", implementation: { className: "HybridRichText" } })
@Android({ language: "kotlin", implementation: { className: "HybridRichText" } })
export declare class RichText extends View {
  public constructor();
  runs: RichRun[];
  fontSize: number;
  /** 0xRRGGBBAA. */
  color: number;
  linkColor: number;
  /** The inline code chip's fill. */
  codeBackground: number;
}
