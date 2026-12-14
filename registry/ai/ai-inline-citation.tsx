import { Fragment } from "react";
import { Copy } from "./ai-common";
import { CitationLink, groupSources, SourceList, type SourcesProps } from "./ai-sources";
import { Row, Stack } from "./layout";

export type CitationSpan = { text: string; sourceIds?: readonly string[] };

// Nitro labels only accept strings. Place native source controls beside each text run.
export function InlineCitation({ spans, sources, onOpen }: SourcesProps & { spans: readonly CitationSpan[] }) {
  const { entries, byId } = groupSources(sources);
  return (
    <Stack>
      <Row layout={{ flexWrap: "wrap", gap: 4 }}>
        {spans.map(({ text, sourceIds }, index) => (
          <Fragment key={index}>
            <Copy>{text}</Copy>
            {Array.from(new Set(sourceIds?.map((id) => byId.get(id)))).map(
              (entry) => entry && <CitationLink key={entry.url.href} entry={entry} onOpen={onOpen} />,
            )}
          </Fragment>
        ))}
      </Row>
      <SourceList entries={entries} onOpen={onOpen} />
    </Stack>
  );
}
