// The native pieces the chat draws with: the app module's RichText (a UILabel on iOS, a TextView on
// Android, with monospace code chips and tappable links), its measurement, and picked-file images.

import { useMemo } from "react";
import { useScaledFontSize } from "flyck/kit";
import { RichText as RichTextView, TextMetrics, type RichRun } from "app-textmetrics";
import {
  Image,
  registerView,
  ScrollView,
  ScrollViewContent,
  viewPropsSetters,
  type SharedViewProps,
} from "nitro-ui-renderer";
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

/** Wide enough that a code line never wraps; its block scrolls sideways instead. */
const NO_WRAP = 100_000;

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

const CODE_PADDING = { horizontal: 12, vertical: 10 } as const;

/**
 * Fenced code in the native monospace style, unwrapped, in a native scroll view that pans sideways
 * when a line is wider than `width`. Its height fits the code exactly.
 */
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
  fontSize = useScaledFontSize()(fontSize);
  const runs: RichRun[] = [
    { text: code === "" ? " " : code, bold: false, italic: false, strike: false, code: true, link: "" },
  ];
  const [size = { width: 0, height: 0 }] = textMetrics().richSizes([runs], fontSize, NO_WRAP);
  const height = Math.ceil(size.height) + CODE_PADDING.vertical * 2;
  return (
    <ScrollView showsVerticalScrollIndicator={false} layout={{ flex: 0, width, height }}>
      <ScrollViewContent
        layout={{
          alignSelf: "flex-start",
          paddingHorizontal: CODE_PADDING.horizontal,
          paddingVertical: CODE_PADDING.vertical,
        }}
      >
        <NativeRichText
          runs={runs}
          fontSize={fontSize}
          color={color}
          linkColor={color}
          codeBackground={0x00000000}
          layout={{ width: Math.ceil(size.width), height: Math.ceil(size.height) }}
        />
      </ScrollViewContent>
    </ScrollView>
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
