// The list benchmark's React Native app: one chat screen, implemented with FlashList v2 and with
// Legend List, chosen by the deep link listbenchrn://bench?list=flash|legend&scenario=…&run=….
// Data, row geometry and workload come from chat-bench's src/bench/benchData.ts, which the flyck
// variant uses too. See docs/research/list-benchmark.md.
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { LegendList, type LegendListRef } from '@legendapp/list/react-native';
import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Image,
  Linking,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import {
  BenchSession,
  GEOMETRY,
  initialMessages,
  parseRunParams,
  postResult,
  type BenchMessage,
  type RunParams,
} from '../chat-bench/src/bench/benchData';

const PHOTOS = [
  require('./assets/photo_01.png'),
  require('./assets/photo_02.png'),
  require('./assets/photo_03.png'),
];
const COLORS = { in: '#ffffff', out: '#d9fdd3', text: '#111b21', meta: '#667781', paper: '#efeae2' };

type ListKind = 'flash' | 'legend';

const Row = memo(function Row({ message, session }: { message: BenchMessage; session: BenchSession }) {
  session.rendered(message.key);
  useLayoutEffect(() => {
    session.mounted(message.key);
    return () => session.unmounted(message.key);
  }, [message.key, session]);
  const align = message.me ? styles.end : styles.start;
  const background = message.me ? styles.out : styles.in;
  if (message.kind === 'photo') {
    return (
      <View style={[styles.row, align, { height: message.height }]}>
        <View style={[styles.photoBubble, background]}>
          <Image
            source={PHOTOS[message.photo]}
            resizeMode="cover"
            style={[styles.photo, { height: message.photoHeight }]}
          />
          <Text style={styles.meta} numberOfLines={1}>
            {message.time}
          </Text>
        </View>
      </View>
    );
  }
  return (
    <View style={[styles.row, align, { height: message.height }]}>
      <View style={[styles.bubble, background, { height: message.height - GEOMETRY.gap }]}>
        <Text style={styles.text} numberOfLines={message.lines}>
          {message.text}
        </Text>
        <Text style={styles.meta} numberOfLines={1}>
          {message.time}
        </Text>
      </View>
    </View>
  );
});

function parseUrl(url: string | null): { list: ListKind; query: Record<string, string> } {
  const query: Record<string, string> = {};
  const search = url?.split('?')[1] ?? '';
  for (const part of search.split('&')) {
    const [key, value] = part.split('=');
    if (key) query[key] = decodeURIComponent(value ?? '');
  }
  return { list: query.list === 'legend' ? 'legend' : 'flash', query };
}

function Bench({ list, params }: { list: ListKind; params: RunParams }) {
  const [session] = useState(() => new BenchSession());
  const [messages, setMessages] = useState(() => initialMessages(params.scenario, session.all));
  const [status, setStatus] = useState('running');
  const flash = useRef<FlashListRef<BenchMessage>>(null);
  const legend = useRef<LegendListRef>(null);
  const state = useRef({ offset: 0, viewport: 0, messages });
  state.current.messages = messages;
  session.adapter ??= {
    scrollToOffset: (offset, animated) =>
      list === 'flash'
        ? flash.current?.scrollToOffset({ offset, animated })
        : legend.current?.scrollToOffset({ offset, animated }),
    offset: () => state.current.offset,
    viewport: () => state.current.viewport,
    leading: () => 0,
    messages: () => state.current.messages,
    setMessages: next => {
      state.current.messages = next;
      setMessages(next);
    },
  };
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    state.current.offset = event.nativeEvent.contentOffset.y;
    state.current.viewport = event.nativeEvent.layoutMeasurement.height;
  };
  useEffect(() => {
    let live = true;
    session.run(params).then(async result => {
      await postResult(result);
      if (live) setStatus(`done ${JSON.stringify(result.metrics)}`);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one run per mount
  }, []);
  const renderItem = ({ item }: { item: BenchMessage }) => <Row message={item} session={session} />;
  const onStartReached = params.scenario === 'prepend' ? () => void session.loadOlder() : undefined;
  return (
    <View
      style={styles.screen}
      onLayout={event => {
        // Until the first scroll event: the list fills the screen below the bar.
        if (state.current.viewport === 0) state.current.viewport = event.nativeEvent.layout.height;
      }}
    >
      {list === 'flash' ? (
        <FlashList
          ref={flash}
          data={messages}
          keyExtractor={message => message.key}
          getItemType={message => message.kind}
          renderItem={renderItem}
          onScroll={onScroll}
          scrollEventThrottle={16}
          maintainVisibleContentPosition={{
            startRenderingFromBottom: true,
            autoscrollToBottomThreshold: params.scenario === 'append' ? 0.2 : undefined,
          }}
          onStartReached={onStartReached}
          onStartReachedThreshold={1}
        />
      ) : (
        <LegendList
          ref={legend}
          data={messages}
          keyExtractor={message => message.key}
          getItemType={message => message.kind}
          getFixedItemSize={message => message.height}
          estimatedItemSize={80}
          recycleItems
          renderItem={renderItem}
          onScroll={onScroll}
          scrollEventThrottle={16}
          initialScrollAtEnd
          maintainVisibleContentPosition
          maintainScrollAtEnd={params.scenario === 'append'}
          onStartReached={onStartReached}
          onStartReachedThreshold={1}
        />
      )}
      <Text style={styles.status} numberOfLines={1}>
        {`${list} ${params.scenario} #${params.run}: ${status}`}
      </Text>
    </View>
  );
}

export default function App() {
  const [target, setTarget] = useState<{ list: ListKind; params: RunParams } | undefined>();
  useEffect(() => {
    Linking.getInitialURL().then(url => {
      const { list, query } = parseUrl(url ?? null);
      setTarget({ list, params: parseRunParams(query, list === 'flash' ? 'flashlist' : 'legendlist', Platform.OS) });
    });
  }, []);
  return (
    <View style={styles.app}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.bar}>
        <Text style={styles.title}>Bench</Text>
      </View>
      {target ? <Bench list={target.list} params={target.params} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: COLORS.paper },
  bar: { paddingTop: Platform.OS === 'ios' ? 54 : 24, height: Platform.OS === 'ios' ? 98 : 80, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f7f7f7' },
  title: { fontSize: 17, fontWeight: '600' },
  screen: { flex: 1 },
  row: { paddingTop: GEOMETRY.gap, paddingHorizontal: GEOMETRY.side },
  start: { alignItems: 'flex-start' },
  end: { alignItems: 'flex-end' },
  in: { backgroundColor: COLORS.in },
  out: { backgroundColor: COLORS.out },
  bubble: { maxWidth: '75%', paddingVertical: GEOMETRY.padV, paddingHorizontal: GEOMETRY.padH, borderRadius: 10 },
  photoBubble: { padding: GEOMETRY.photoInset, width: GEOMETRY.photoWidth + 2 * GEOMETRY.photoInset, borderRadius: 10 },
  photo: { width: GEOMETRY.photoWidth, borderRadius: 8 },
  text: { fontSize: GEOMETRY.fontSize, lineHeight: GEOMETRY.line, color: COLORS.text },
  meta: { fontSize: GEOMETRY.metaFontSize, height: GEOMETRY.meta, color: COLORS.meta, alignSelf: 'flex-end' },
  status: { position: 'absolute', bottom: 2, left: 4, fontSize: 10 },
});
