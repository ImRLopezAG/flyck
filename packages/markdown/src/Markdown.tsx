import { memo, useLayoutEffect, useState } from "react";
import { registerView, View, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import { MarkdownText, type MarkdownRun } from "./Markdown.nitro";
import { MarkdownStream, type Block } from "./stream";

interface TextProps extends SharedViewProps {
  runs: MarkdownRun[];
  heading: number;
}

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    FlyckMarkdownText: { view: MarkdownText; props: TextProps };
  }
}

const Text = registerView("FlyckMarkdownText", () => new MarkdownText(), {
  ...viewPropsSetters,
  runs: (view: MarkdownText, runs: MarkdownRun[]) => {
    view.runs = runs;
  },
  heading: (view: MarkdownText, heading: number) => {
    view.heading = heading;
  },
} as never);

const Line = memo(function Line({ block }: { block: Block }) {
  if (block.cells.length === 1) return <Text runs={block.cells[0]!} heading={block.heading} />;
  return (
    <View layout={{ flexDirection: "row", gap: 8 }}>
      {block.cells.map((runs, index) => (
        <Text key={index} layout={{ flexGrow: 1, width: 0 }} runs={runs} heading={0} />
      ))}
    </View>
  );
});

const Page = memo(function Page({ blocks }: { blocks: Block[] }) {
  return blocks.map((block) => <Line key={block.offset} block={block} />);
});

export interface MarkdownProps {
  children: string;
  streaming?: boolean;
}

export function Markdown({ children, streaming = false }: MarkdownProps) {
  const [session] = useState(() => {
    const parser = new MarkdownStream();
    return { parser, text: children, streaming, timer: undefined as ReturnType<typeof setTimeout> | undefined };
  });
  const [pages, setPages] = useState(() => session.parser.update(children, streaming));
  useLayoutEffect(() => {
    if (session.text === children && session.streaming === streaming) return;
    const shortened = children.length < session.text.length;
    session.text = children;
    session.streaming = streaming;
    const flush = () => {
      session.timer = undefined;
      setPages(session.parser.update(session.text, session.streaming));
    };
    if (!streaming || shortened) {
      clearTimeout(session.timer);
      flush();
    } else session.timer ??= setTimeout(flush, 16);
  }, [session, children, streaming]);
  useLayoutEffect(
    () => () => {
      clearTimeout(session.timer);
      session.timer = undefined;
    },
    [session],
  );
  return (
    <View layout={{ flexDirection: "column", gap: 4 }}>
      {pages.map((blocks, index) => (
        <Page key={index} blocks={blocks} />
      ))}
    </View>
  );
}
