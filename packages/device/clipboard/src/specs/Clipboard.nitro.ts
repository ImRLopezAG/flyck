import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/Clipboard";

/**
 * The system clipboard for text. Reading is explicit: on iOS it shows the system paste prompt when
 * the text came from another app, and on Android only works while the app is focused.
 */
@Android({
  language: "kotlin",
  implementation: { className: "HybridClipboard" },
})
@iOS({
  language: "swift",
  implementation: { className: "HybridClipboard" },
})
export declare class Clipboard extends HybridObject {
  public constructor();
  set(text: string): void;
  /** The clipboard's text, or undefined when it holds none or the system refuses the read. */
  get(): Promise<string | undefined>;
  /** Whether the clipboard holds text, without reading it, so it shows no paste prompt. */
  hasText(): boolean;
  /** Called when the clipboard's contents change, without reading them. */
  onChange?: () => void;
}
