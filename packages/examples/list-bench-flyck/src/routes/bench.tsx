import { List, type ListRef, type ListScrollEvent } from "@flyck/ui";
import { createFileRoute } from "flyck";
import { Image, Text, View } from "nitro-ui-renderer";
import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Platform } from "nitro-ui-core";
import photo01 from "../../public/photos/photo_01.png";
import photo02 from "../../public/photos/photo_02.png";
import photo03 from "../../public/photos/photo_03.png";
import { BindTiming } from "../bench/bindTiming";
import {
  BenchSession,
  GEOMETRY,
  initialMessages,
  parseRunParams,
  postResult,
  type BenchMessage,
} from "../bench/benchData";

// The list benchmark's flyck app (docs/research/list-benchmark.md): the same conversation, rows
// and workload as the list-bench-flashlist and list-bench-legendlist apps, and nothing else.
// scripts/run-list-bench.ts opens listbenchflyck://bench?scenario=…&run=….

const PHOTOS = [photo01, photo02, photo03];
const COLORS = { in: 0xffffffff, out: 0xd9fdd3ff, text: 0x111b21ff, meta: 0x667781ff, paper: 0xefeae2ff };

const timing = new BindTiming();

const Row = memo(function Row({ message, session }: { message: BenchMessage; session: BenchSession }) {
  const start = performance.now();
  const content = RowContent({ message, session });
  timing.rendered(message.kind, performance.now() - start);
  return content;
});

function RowContent({ message, session }: { message: BenchMessage; session: BenchSession }) {
  session.rendered(message.key);
  useLayoutEffect(() => {
    session.mounted(message.key);
    return () => session.unmounted(message.key);
  }, [message.key, session]);
  const side = message.me ? "flex-end" : "flex-start";
  const background = message.me ? COLORS.out : COLORS.in;
  if (message.kind === "photo") {
    return (
      <View
        layout={{
          height: message.height,
          paddingTop: GEOMETRY.gap,
          paddingHorizontal: GEOMETRY.side,
          alignItems: side,
        }}
      >
        <View
          layout={{ padding: GEOMETRY.photoInset, width: GEOMETRY.photoWidth + 2 * GEOMETRY.photoInset }}
          style={{ background, cornerRadius: 10 }}
        >
          <Image
            image={PHOTOS[message.photo]!}
            resizeMode="cover"
            layout={{ width: GEOMETRY.photoWidth, height: message.photoHeight }}
            style={{ cornerRadius: 8 }}
          />
          <Text
            fontSize={GEOMETRY.metaFontSize}
            color={COLORS.meta}
            numberOfLines={1}
            iosRenderer="core-text"
            layout={{ height: GEOMETRY.meta, alignSelf: "flex-end" }}
          >
            {message.time}
          </Text>
        </View>
      </View>
    );
  }
  return (
    <View
      layout={{ height: message.height, paddingTop: GEOMETRY.gap, paddingHorizontal: GEOMETRY.side, alignItems: side }}
    >
      <View
        layout={{
          maxWidth: "75%",
          paddingVertical: GEOMETRY.padV,
          paddingHorizontal: GEOMETRY.padH,
          height: message.height - GEOMETRY.gap,
        }}
        style={{ background, cornerRadius: 10 }}
      >
        <Text fontSize={GEOMETRY.fontSize} lineHeight={GEOMETRY.line} color={COLORS.text} numberOfLines={message.lines}>
          {message.text}
        </Text>
        <Text
          fontSize={GEOMETRY.metaFontSize}
          color={COLORS.meta}
          numberOfLines={1}
          iosRenderer="core-text"
          layout={{ height: GEOMETRY.meta, alignSelf: "flex-end" }}
        >
          {message.time}
        </Text>
      </View>
    </View>
  );
}

export const Route = createFileRoute("/bench")({
  validateSearch: (search: Record<string, unknown>) => ({
    scenario: typeof search.scenario === "string" ? search.scenario : undefined,
    run: typeof search.run === "string" || typeof search.run === "number" ? String(search.run) : undefined,
    port: typeof search.port === "string" || typeof search.port === "number" ? String(search.port) : undefined,
  }),
  screen: () => ({ title: "Bench" }),
  component: function Bench() {
    const search = Route.useSearch();
    const params = parseRunParams(search, "flyck", Platform.OS);
    const [session] = useState(() => new BenchSession());
    const [messages, setMessages] = useState(() => initialMessages(params.scenario, session.all));
    const [status, setStatus] = useState("running");
    const list = useRef<ListRef<BenchMessage>>(null);
    const state = useRef({ offset: 0, viewport: 0, content: 0, messages });
    state.current.messages = messages;
    session.adapter ??= {
      scrollToOffset: (offset, animated) => list.current?.scrollToOffset({ offset, animated }),
      offset: () => state.current.offset,
      viewport: () => state.current.viewport,
      leading: () => 0,
      content: () => state.current.content,
      messages: () => state.current.messages,
      setMessages: (next) => {
        state.current.messages = next;
        setMessages(next);
      },
    };
    const onScroll = (event: ListScrollEvent) => {
      state.current.offset = event.contentOffset.y;
      state.current.viewport = event.layoutMeasurement.height;
      state.current.content = event.contentSize.height;
    };
    useEffect(() => {
      let live = true;
      void session.run(params).then(async (result) => {
        Object.assign(result.metrics, timing.metrics());
        await postResult(result);
        if (live) setStatus(`done ${JSON.stringify(result.metrics)}`);
      });
      return () => {
        live = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps -- one run per mount
    }, []);
    return (
      <View layout={{ flex: 1 }} style={{ background: COLORS.paper }}>
        <List
          ref={list}
          data={messages}
          keyExtractor={(message) => message.key}
          getItemType={(message) => message.kind}
          getFixedItemSize={(message) => message.height}
          renderItem={({ item }) => <Row message={item} session={session} />}
          onScroll={onScroll}
          onBind={(info) => timing.bound(info)}
          initialScrollAtEnd
          maintainScrollAtEnd={params.scenario === "append"}
          layout={{ flex: 1 }}
        />
        <Text
          fontSize={10}
          numberOfLines={1}
          iosRenderer="core-text"
          layout={{ position: "absolute", bottom: 2, left: 4 }}
        >
          {`flyck ${params.scenario} #${params.run}: ${status}`}
        </Text>
      </View>
    );
  },
});
