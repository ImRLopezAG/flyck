import "./app";
import { createRef, useLayoutEffect, useRef } from "react";
import { describe, expect, it, render, waitFor } from "nitro-ui-harness";
import { List, SectionList, type ListRef, type ListScrollEvent, type ViewToken } from "@flyck/ui";
import { Text, View, type ViewRef } from "nitro-ui-renderer";

// flyck's List on device with the FlashList v2 / Legend List props: data + renderItem, header,
// footer, separators, edge callbacks, viewability, maintainScrollAtEnd and the scroll ref.

type Message = { id: string; n: number };
const message = (n: number): Message => ({ id: `m${n}`, n });
const messages = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => message(from + i));
const ROW = 48;
const frames = (count = 3) =>
  new Promise<void>((resolve) => {
    const step = (left: number) => (left === 0 ? resolve() : requestAnimationFrame(() => step(left - 1)));
    step(count);
  });

function setup() {
  const rows = new Map<number, ViewRef>();
  const scroll = { y: Number.NaN, content: 0, viewport: 0, first: -1, last: -1 };
  const onScroll = (event: ListScrollEvent) => {
    scroll.y = event.contentOffset.y;
    scroll.content = event.contentSize.height;
    scroll.viewport = event.layoutMeasurement.height;
    scroll.first = event.firstVisibleIndex;
    scroll.last = event.lastVisibleIndex;
  };
  function Row({ n }: { n: number }) {
    const ref = useRef<ViewRef>(null);
    useLayoutEffect(() => {
      const view = ref.current!;
      rows.set(n, view);
      return () => {
        if (rows.get(n) === view) rows.delete(n);
      };
    }, [n]);
    return (
      <View ref={ref} layout={{ height: ROW, justifyContent: "center", paddingHorizontal: 12 }}>
        <Text numberOfLines={1} iosRenderer="core-text">{`row ${n}`}</Text>
      </View>
    );
  }
  const renderItem = ({ item }: { item: Message }) => <Row n={item.n} />;
  const top = (n: number) => rows.get(n)?.getFrameInWindow().y;
  return { rows, scroll, onScroll, renderItem, top };
}

describe("flyck List (FlashList / Legend List API)", () => {
  it("reports the current viewport when a ref attaches to a stationary list", async () => {
    const list = setup();
    const data = messages(0, 100);
    const ref = createRef<ListRef<Message>>();
    const screen = (observe: boolean) => (
      <List
        ref={observe ? ref : null}
        data={data}
        getFixedItemSize={() => ROW}
        renderItem={list.renderItem}
        layout={{ flex: 1 }}
      />
    );
    const view = await render(screen(false));
    await waitFor(() => expect(list.rows.has(0)).toBe(true));
    await frames();
    await view.rerender(screen(true));
    await waitFor(() => expect(ref.current!.getState().contentLength).toBeCloseTo(100 * ROW, 0));
    expect(ref.current!.getState().scrollLength).toBeGreaterThan(0);
  });

  it("reports content size, viewport and visible range, and scrolls the ref to an exact index", async () => {
    const list = setup();
    const ref = createRef<ListRef<Message>>();
    await render(
      <List
        ref={ref}
        data={messages(0, 500)}
        getFixedItemSize={() => ROW}
        renderItem={list.renderItem}
        onScroll={list.onScroll}
        layout={{ flex: 1 }}
      />,
    );
    await waitFor(() => expect(list.scroll.content).toBeCloseTo(500 * ROW, 0), { timeout: 3000 });
    expect(list.scroll.viewport).toBeGreaterThan(0);
    expect(list.scroll.first).toBe(0);

    await ref.current!.scrollToIndex({ index: 300, animated: false });
    await waitFor(() => expect(list.scroll.y).toBeCloseTo(300 * ROW, 0), { timeout: 3000 });
    await frames();
    expect(list.scroll.first).toBe(300);

    ref.current!.scrollToOffset({ offset: 1000, animated: false });
    await waitFor(() => expect(list.scroll.y).toBeCloseTo(1000, 0), { timeout: 3000 });

    ref.current!.scrollToEnd();
    await waitFor(() => expect(list.scroll.y).toBeCloseTo(500 * ROW - list.scroll.viewport, 0), { timeout: 3000 });
    ref.current!.scrollToTop({ animated: false });
    await waitFor(() => expect(list.scroll.y).toBeCloseTo(0, 0), { timeout: 3000 });
  });

  it("renders the header, footer and separators, and the empty component for no data", async () => {
    const list = setup();
    const seen = { header: false, footer: false, separators: 0 };
    const Separator = () => {
      seen.separators++;
      return <View layout={{ height: 1 }} />;
    };
    const view = await render(
      <List
        data={messages(0, 3)}
        renderItem={list.renderItem}
        ListHeaderComponent={() => {
          seen.header = true;
          return (
            <Text numberOfLines={1} iosRenderer="core-text">
              header
            </Text>
          );
        }}
        ListFooterComponent={() => {
          seen.footer = true;
          return (
            <Text numberOfLines={1} iosRenderer="core-text">
              footer
            </Text>
          );
        }}
        ItemSeparatorComponent={Separator}
        layout={{ flex: 1 }}
      />,
    );
    await waitFor(() => expect(list.top(2)).toBeDefined(), { timeout: 3000 });
    expect(seen).toEqual({ header: true, footer: true, separators: 2 });
    // The header pushes the first row down.
    expect(list.top(1)! - list.top(0)!).toBeCloseTo(ROW + 1, 0);

    let empty = false;
    await view.rerender(
      <List
        data={[]}
        renderItem={list.renderItem}
        ListEmptyComponent={() => {
          empty = true;
          return (
            <Text numberOfLines={1} iosRenderer="core-text">
              nothing here
            </Text>
          );
        }}
        layout={{ flex: 1 }}
      />,
    );
    await waitFor(() => expect(empty).toBe(true), { timeout: 3000 });
  });

  it("calls onStartReached and onEndReached at the edges, and onViewableItemsChanged as rows scroll", async () => {
    const list = setup();
    const ref = createRef<ListRef<Message>>();
    const calls = { start: 0, end: 0 };
    let viewable: string[] = [];
    await render(
      <List
        ref={ref}
        data={messages(0, 200)}
        getFixedItemSize={() => ROW}
        renderItem={list.renderItem}
        onScroll={list.onScroll}
        onStartReached={() => calls.start++}
        onEndReached={() => calls.end++}
        onViewableItemsChanged={({ viewableItems }: { viewableItems: ViewToken<Message>[] }) => {
          viewable = viewableItems.map((token) => token.key);
        }}
        layout={{ flex: 1 }}
      />,
    );
    await waitFor(() => expect(calls.start).toBe(1), { timeout: 3000 });
    expect(calls.end).toBe(0);
    expect(viewable[0]).toBe("m0");
    ref.current!.scrollToEnd();
    await waitFor(() => expect(calls.end).toBe(1), { timeout: 3000 });
    await waitFor(() => expect(viewable.at(-1)).toBe("m199"), { timeout: 3000 });
  });

  it("maintainScrollAtEnd + initialScrollAtEnd keep the newest message in view as messages arrive", async () => {
    const list = setup();
    let data = messages(0, 60);
    const screen = () => (
      <List
        data={data}
        getFixedItemSize={() => ROW}
        renderItem={list.renderItem}
        onScroll={list.onScroll}
        initialScrollAtEnd
        maintainScrollAtEnd
        layout={{ flex: 1 }}
      />
    );
    const view = await render(screen());
    await waitFor(() => expect(list.scroll.y).toBeCloseTo(60 * ROW - list.scroll.viewport, 0), { timeout: 3000 });
    for (const n of [60, 61, 62]) {
      data = [...data, message(n)];
      await view.rerender(screen());
      await waitFor(() => expect(list.scroll.y).toBeCloseTo((n + 1) * ROW - list.scroll.viewport, 0), {
        timeout: 3000,
      });
    }
  });

  it("maintainScrollAtEnd keeps a 10,000-row chat of mixed heights pinned as messages arrive", async () => {
    const list = setup();
    const height = (n: number) => ROW + (n % 5) * 22;
    let data = messages(0, 10_000);
    const total = () => data.reduce((sum, row) => sum + height(row.n), 0);
    const screen = () => (
      <List
        data={data}
        getItemType={(row) => (row.n % 8 === 0 ? "photo" : "text")}
        getFixedItemSize={(row) => height(row.n)}
        renderItem={list.renderItem}
        onScroll={list.onScroll}
        initialScrollAtEnd
        maintainScrollAtEnd
        layout={{ flex: 1 }}
      />
    );
    const view = await render(screen());
    await waitFor(() => expect(list.scroll.y).toBeCloseTo(total() - list.scroll.viewport, 0), { timeout: 5000 });
    await frames(30);
    for (const n of [10_000, 10_001, 10_002, 10_003, 10_004]) {
      data = [...data, message(n)];
      await view.rerender(screen());
      await frames(20);
      await waitFor(() => expect(list.scroll.y).toBeCloseTo(total() - list.scroll.viewport, 0), { timeout: 3000 });
      await waitFor(() => expect(list.top(n)).toBeDefined(), { timeout: 3000 });
    }
  });

  it("alignItemsAtEnd puts a short list's rows at the bottom", async () => {
    const list = setup();
    const box = { current: null as ViewRef | null };
    await render(
      <View ref={(view) => void (box.current = view)} layout={{ flex: 1 }}>
        <List
          data={messages(0, 3)}
          getFixedItemSize={() => ROW}
          renderItem={list.renderItem}
          alignItemsAtEnd
          layout={{ flex: 1 }}
        />
      </View>,
    );
    await waitFor(
      () => {
        const frame = box.current!.getFrameInWindow();
        const row = list.rows.get(2)?.getFrameInWindow();
        expect(row).toBeDefined();
        expect(Math.abs(frame.y + frame.height - (row!.y + row!.height))).toBeLessThan(1.5);
      },
      { timeout: 3000 },
    );
  });

  it("SectionList keeps the current section header stuck at the top, and the next one pushes it out", async () => {
    const HEADER = 32;
    const headers = new Map<string, Set<ViewRef>>();
    function Header({ title }: { title: string }) {
      const ref = useRef<ViewRef>(null);
      useLayoutEffect(() => {
        const view = ref.current!;
        const set = headers.get(title) ?? new Set();
        set.add(view);
        headers.set(title, set);
        return () => void headers.get(title)?.delete(view);
      }, [title]);
      return (
        <View
          ref={ref}
          layout={{ height: HEADER, justifyContent: "center", paddingHorizontal: 12 }}
          style={{ background: 0xddddddff }}
        >
          <Text numberOfLines={1} iosRenderer="core-text">
            {title}
          </Text>
        </View>
      );
    }
    const sections = Array.from({ length: 20 }, (_, s) => ({
      key: `s${s}`,
      title: `section ${s}`,
      data: messages(s * 100, s * 100 + 20),
    }));
    const list = setup();
    const ref = createRef<ListRef<unknown>>();
    const box = { current: null as ViewRef | null };
    await render(
      <View ref={(view) => void (box.current = view)} layout={{ flex: 1 }}>
        <SectionList
          ref={ref as never}
          sections={sections}
          renderItem={({ item }) => list.renderItem({ item })}
          renderSectionHeader={({ section }) => <Header title={String(section.title)} />}
          getFixedItemSize={() => ROW}
          sectionHeaderSize={HEADER}
          onScroll={list.onScroll}
          layout={{ flex: 1 }}
        />
      </View>,
    );
    await waitFor(() => expect(list.scroll.viewport).toBeGreaterThan(0), { timeout: 3000 });
    const sectionLength = HEADER + 20 * ROW;
    const ys = (title: string) => [...(headers.get(title) ?? [])].map((view) => view.getFrameInWindow().y);
    const listTop = () => box.current!.getFrameInWindow().y;
    // Halfway through section 3: its header sits at the top of the list.
    ref.current!.scrollToOffset({ offset: 3 * sectionLength + 200, animated: false });
    await waitFor(() => expect(ys("section 3").some((y) => Math.abs(y - listTop()) < 1.5)).toBe(true), {
      timeout: 3000,
    });
    // Section 4's header 10 points below the top: it has pushed section 3's up by HEADER - 10.
    ref.current!.scrollToOffset({ offset: 4 * sectionLength - 10, animated: false });
    await waitFor(
      () => expect(ys("section 3").some((y) => Math.abs(y - (listTop() - (HEADER - 10))) < 1.5)).toBe(true),
      { timeout: 3000 },
    );
    // Back at the very top nothing is stuck: section 0's header is in its own place only.
    ref.current!.scrollToOffset({ offset: 0, animated: false });
    await waitFor(() => expect(ys("section 0").every((y) => Math.abs(y - listTop()) < 1.5)).toBe(true), {
      timeout: 3000,
    });
  });

  it("lays out a horizontal list and scrolls it to an exact index", async () => {
    const WIDTH = 100;
    const cells = new Map<number, ViewRef>();
    function Cell({ n }: { n: number }) {
      const ref = useRef<ViewRef>(null);
      useLayoutEffect(() => {
        const view = ref.current!;
        cells.set(n, view);
        return () => {
          if (cells.get(n) === view) cells.delete(n);
        };
      }, [n]);
      return (
        <View ref={ref} layout={{ width: WIDTH, flex: 1, justifyContent: "center" }}>
          <Text numberOfLines={1} iosRenderer="core-text">{`cell ${n}`}</Text>
        </View>
      );
    }
    const scroll = { x: Number.NaN, content: 0 };
    const ref = createRef<ListRef<Message>>();
    const box = { current: null as ViewRef | null };
    await render(
      <View ref={(view) => void (box.current = view)} layout={{ height: 120 }}>
        <List
          ref={ref}
          horizontal
          data={messages(0, 50)}
          getFixedItemSize={() => WIDTH}
          renderItem={({ item }) => <Cell n={item.n} />}
          onScroll={(event) => {
            scroll.x = event.contentOffset.x;
            scroll.content = event.contentSize.width;
          }}
          layout={{ flex: 1 }}
        />
      </View>,
    );
    await waitFor(() => expect(scroll.content).toBeCloseTo(50 * WIDTH, 0), { timeout: 3000 });
    await waitFor(
      () => expect(cells.get(1)?.getFrameInWindow().x).toBeCloseTo(box.current!.getFrameInWindow().x + WIDTH, 0),
      {
        timeout: 3000,
      },
    );
    await ref.current!.scrollToIndex({ index: 20, animated: false });
    await waitFor(() => expect(scroll.x).toBeCloseTo(20 * WIDTH, 0), { timeout: 3000 });
    await waitFor(() => expect(cells.get(20)?.getFrameInWindow().x).toBeCloseTo(box.current!.getFrameInWindow().x, 0), {
      timeout: 3000,
    });
  });

  it("takes pull-to-refresh props: shows and ends refreshing without disturbing the rows", async () => {
    const list = setup();
    let refreshing = true;
    const screen = () => (
      <List
        data={messages(0, 40)}
        getFixedItemSize={() => ROW}
        renderItem={list.renderItem}
        onScroll={list.onScroll}
        refreshing={refreshing}
        onRefresh={() => {}}
        layout={{ flex: 1 }}
      />
    );
    const view = await render(screen());
    await waitFor(() => expect(list.top(0)).toBeDefined(), { timeout: 3000 });
    refreshing = false;
    await view.rerender(screen());
    await frames(10);
    await waitFor(() => expect(list.top(1)! - list.top(0)!).toBeCloseTo(ROW, 0), { timeout: 3000 });
  });
});
