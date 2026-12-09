import { RichText as RichTextView, type RichRun } from "app-textmetrics";
import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";

interface RichTextProps extends SharedViewProps {
  runs: RichRun[];
  fontSize: number;
  color: number;
  linkColor: number;
  codeBackground: number;
}

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    ChatRichText: { view: RichTextView; props: RichTextProps };
  }
}

/**
 * A formatted message: the app module's native RichText (Modules/TextMetrics). Give it the size
 * `TextMetrics.richSizes` measured, which lays the runs out with the same code.
 */
export const RichText = registerView("ChatRichText", () => new RichTextView(), {
  ...viewPropsSetters,
  runs: (view: RichTextView, runs: RichRun[]) => {
    view.runs = runs;
  },
  fontSize: (view: RichTextView, size: number) => {
    view.fontSize = size;
  },
  color: (view: RichTextView, color: number) => {
    view.color = color;
  },
  linkColor: (view: RichTextView, color: number) => {
    view.linkColor = color;
  },
  codeBackground: (view: RichTextView, color: number) => {
    view.codeBackground = color;
  },
} as never);
