import { Disclosure, MarkdownView, type MarkdownRenderer } from "./ai-common";

/** Accept only the provider's public summary. */
export function Reasoning({
  publicSummary,
  streaming,
  renderer,
}: {
  publicSummary: string;
  streaming?: boolean;
  renderer?: MarkdownRenderer;
}) {
  return publicSummary ? (
    <Disclosure title={streaming ? "Updating summary…" : "Reasoning summary"}>
      <MarkdownView renderer={renderer} streaming={streaming}>
        {publicSummary}
      </MarkdownView>
    </Disclosure>
  ) : null;
}
