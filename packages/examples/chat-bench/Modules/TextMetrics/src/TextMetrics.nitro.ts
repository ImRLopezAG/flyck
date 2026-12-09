import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/TextMetrics";

/**
 * Measures wrapped text the way NitroUI's `<Text>` lays it out (UILabel on iOS, TextView on
 * Android, regular system font), so list rows can declare exact heights before they are shown.
 */
@iOS({ language: "swift", implementation: { className: "HybridTextMetrics" } })
@Android({ language: "kotlin", implementation: { className: "HybridTextMetrics" } })
export declare class TextMetrics extends HybridObject {
  public constructor();
  /** The window's width in points. */
  readonly windowWidth: number;
  /** The height, in points, of each text wrapped at `width` points in the `fontSize` regular system font. */
  heights(texts: string[], fontSize: number, width: number): number[];
}
