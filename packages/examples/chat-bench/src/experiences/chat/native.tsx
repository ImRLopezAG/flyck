// The native pieces the chat draws with: the app module's RichText (a UILabel on iOS, a TextView on
// Android, with monospace code chips and tappable links), its measurement, and picked-file images.

import { useMemo } from "react";
import { useScaledFontSize } from "flyck/kit";
import { RichText as RichTextView, TextMetrics, type RichRun } from "app-textmetrics";
import { Image, registerView, View, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import { ImageFactory, ImageLoader } from "nitro-ui-renderer/hybrids";
import type { MarkdownRun } from "./markdown";

interface NativeRichTextProps extends SharedViewProps {
  runs: RichRun[];
  fontSize: number;
  color: number;
  linkColor: number;
  codeBackground: number;
}

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    ExperienceChatRichText: { view: RichTextView; props: NativeRichTextProps };
  }
}

const NativeRichText = registerView("ExperienceChatRichText", () => new RichTextView(), {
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

let metrics: TextMetrics | undefined;
const textMetrics = () => (metrics ??= new TextMetrics());

export interface RichTextProps {
  runs: readonly MarkdownRun[];
  fontSize: number;
  wrap: number;
  color: number;
  linkColor: number;
  codeBackground: number;
}

/** Styled text, drawn and measured natively by the same code, so its box fits it exactly. */
export function RichText({ runs, fontSize, wrap, color, linkColor, codeBackground }: RichTextProps) {
  fontSize = useScaledFontSize()(fontSize);
  const native = runs as RichRun[];
  const [size = { width: 0, height: 0 }] = textMetrics().richSizes([native], fontSize, wrap);
  return (
    <NativeRichText
      runs={native}
      fontSize={fontSize}
      color={color}
      linkColor={linkColor}
      codeBackground={codeBackground}
      layout={{ width: Math.ceil(size.width), height: Math.ceil(size.height) }}
    />
  );
}

// Wrap long lines so a horizontal drag always belongs to the message swipe actions.
export function CodeText({
  code,
  fontSize,
  width,
  color,
}: {
  code: string;
  fontSize: number;
  width: number;
  color: number;
}) {
  return (
    <View layout={{ paddingHorizontal: 12, paddingVertical: 10 }}>
      <RichText
        runs={[{ text: code || " ", bold: false, italic: false, strike: false, code: true, link: "" }]}
        fontSize={fontSize}
        wrap={width - 26}
        color={color}
        linkColor={color}
        codeBackground={0}
      />
    </View>
  );
}

/** Release the loader when its thumbnail leaves the list. */
export function Thumbnail({ uri }: { uri: string }) {
  const image = useMemo(
    () =>
      new ImageLoader(() => ImageFactory.loadFromFileAsync(uri.replace(/^file:\/\//, "")), {
        allowCaching: true,
      }),
    [uri],
  );
  return <Image image={image} resizeMode="cover" layout={{ width: 64, height: 64 }} />;
}
