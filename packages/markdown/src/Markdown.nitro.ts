import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/MarkdownText";

export interface MarkdownRun {
  text: string;
  bold: boolean;
  italic: boolean;
  strike: boolean;
  code: boolean;
  link: string;
}

@iOS({ language: "swift", implementation: { className: "HybridMarkdownText" } })
@Android({ language: "kotlin", implementation: { className: "HybridMarkdownText" } })
export declare class MarkdownText extends View {
  public constructor();
  runs: MarkdownRun[];
  heading: number;
}
