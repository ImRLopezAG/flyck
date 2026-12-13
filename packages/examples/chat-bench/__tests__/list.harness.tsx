import "./app";
import { useLayoutEffect, useRef } from "react";
import { describe, expect, it, render, waitFor } from "nitro-ui-harness";
import { List, simulateListTouch } from "@flyck/ui";
import {
  ListDataSource,
  Text,
  View,
  type ListItem,
  type ListRenderers,
  type ScrollEvent,
  type ViewRef,
} from "nitro-ui-renderer";

// flyck's List on device: the three behaviours it adds to NitroUI's List.

type Rows = { row: { n: number } };
type Anchor = { type: "row"; key: string; alignment: number } | undefined;

// Multiples of 8 points are whole pixels at every common density (1x to 3.5x, 2.625x included), so
// Android's per-row pixel rounding adds nothing up over 1,500 rows.
const height = (n: number) => 40 + (((n % 7) + 7) % 7) * 8;
const item = (n: number): ListItem<Rows> => ({ type: "row", key: `${n}`, data: { n }, height: height(n) });
const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => item(from + i));
const sum = (from: number, to: number) => range(from, to).reduce((total, row) => total + row.height!, 0);
const frames = (count = 3) =>
  new Promise<void>((resolve) => {
    const step = (left: number) => (left === 0 ? resolve() : requestAnimationFrame(() => step(left - 1)));
    step(count);
  });

function setup(items: ListItem<Rows>[]) {
  const source = new ListDataSource<Rows>({ isContentEqualByType: { row: (a, b) => a.data.n === b.data.n } });
  source.replaceData(items);
  const rows = new Map<number, ViewRef>();
  /** Renders of each row's component, by row number. */
  const renders = new Map<number, number>();
  const indices = new Map<number, () => number>();
  const scroll = { y: Number.NaN };
  const onScroll = (event: ScrollEvent) => {
    scroll.y = event.contentOffset.y;
  };
  function Row({ n }: { n: number }) {
    renders.set(n, (renders.get(n) ?? 0) + 1);
    const ref = useRef<ViewRef>(null);
    useLayoutEffect(() => {
      const view = ref.current!;
      rows.set(n, view);
      return () => {
        if (rows.get(n) === view) rows.delete(n);
      };
    }, [n]);
    return (
      <View ref={ref} layout={{ flex: 1, justifyContent: "center", paddingHorizontal: 12 }}>
        <Text numberOfLines={1} iosRenderer="core-text">{`row ${n}`}</Text>
      </View>
    );
  }
  const renderers: ListRenderers<Rows> = {
    row: (info) => {
      const { item } = info;
      indices.set(item.data.n, () => info.getIndex());
      return <Row n={item.data.n} />;
    },
  };
  const box = { current: null as ViewRef | null };
  const attach = (view: ViewRef | null) => {
    box.current = view;
  };
  // `footer` is a bar under the list, like a chat's composer: changing it resizes the list.
  const screen = (anchor: Anchor, footer = 0) => (
    <View layout={{ flex: 1 }}>
      <View ref={attach} layout={{ flex: 1 }}>
        <List dataSource={source} renderers={renderers} anchorItem={anchor} onScroll={onScroll} layout={{ flex: 1 }} />
      </View>
      <View layout={{ height: footer }} />
    </View>
  );
  const top = (n: number) => rows.get(n)?.getFrameInWindow().y;
  /** How far the row's bottom edge sits above the list's bottom edge. */
  const gapBelow = (n: number) => {
    const row = rows.get(n)!.getFrameInWindow();
    const list = box.current!.getFrameInWindow();
    return list.y + list.height - (row.y + row.height);
  };
  return { source, screen, scroll, top, gapBelow, renders, indices };
}

describe("flyck List", () => {
  it("lays out declared sizes exactly: a far anchor lands on the sum of the rows above it", async () => {
    const list = setup(range(0, 2000));
    await render(list.screen({ type: "row", key: "1500", alignment: 0 }));
    await waitFor(() => expect(list.top(1500)).toBeDefined(), { timeout: 3000 });
    await frames();
    // With estimated sizes, the 1,500 unseen rows above would count as estimates instead.
    await waitFor(() => expect(Math.abs(list.scroll.y - sum(0, 1500))).toBeLessThan(1), { timeout: 3000 });
  });

  it("keeps the top visible row in place when rows are inserted or removed above it", async () => {
    const list = setup(range(0, 300));
    const view = await render(list.screen({ type: "row", key: "40", alignment: 0 }));
    await waitFor(() => expect(list.top(40)).toBeDefined(), { timeout: 3000 });
    await frames();
    // Release the anchor: an anchored list is placed by its anchor, not by this rule.
    await view.rerender(list.screen(undefined));
    await frames();
    const before = list.top(40)!;

    list.source.replaceData([...range(-200, 0), ...range(0, 300)]);
    await frames();
    expect(list.top(40)).toBeCloseTo(before, 0);

    list.source.replaceData(range(-50, 300));
    await frames();
    expect(list.top(40)).toBeCloseTo(before, 0);
  });

  it("ignores an anchor change while a finger is on the list, and follows it again after", async () => {
    const list = setup(range(0, 60));
    const view = await render(list.screen({ type: "row", key: "59", alignment: 1 }));
    await waitFor(() => expect(list.top(59)).toBeDefined(), { timeout: 3000 });
    await frames();
    const resting = list.scroll.y;

    simulateListTouch(true);
    try {
      list.source.insertItem(60, item(60));
      await view.rerender(list.screen({ type: "row", key: "60", alignment: 1 }));
      await frames();
      expect(list.scroll.y).toBeCloseTo(resting, 0);
    } finally {
      simulateListTouch(false);
    }

    await view.rerender(list.screen({ type: "row", key: "60", alignment: 0.999999 }));
    await waitFor(() => expect(list.scroll.y).toBeCloseTo(resting + height(60), 0), { timeout: 3000 });
  });

  it("keeps a bottom anchor pinned when the list's height changes", async () => {
    const list = setup(range(0, 80));
    const anchor: Anchor = { type: "row", key: "79", alignment: 1 };
    const view = await render(list.screen(anchor, 120));
    await waitFor(() => expect(list.top(79)).toBeDefined(), { timeout: 3000 });
    await frames();
    expect(Math.abs(list.gapBelow(79))).toBeLessThan(1);
    // The bar below shrinks (the list grows), then grows (the list shrinks), as a composer or keyboard does.
    for (const footer of [36, 300, 0, 120]) {
      await view.rerender(list.screen(anchor, footer));
      await frames(4);
      expect(Math.abs(list.gapBelow(79))).toBeLessThan(1);
    }
  });

  it("renders only new rows when a page is prepended, and looks indices up when asked", async () => {
    const list = setup(range(0, 300));
    const view = await render(list.screen({ type: "row", key: "40", alignment: 0 }));
    await waitFor(() => expect(list.top(40)).toBeDefined(), { timeout: 3000 });
    await frames();
    await view.rerender(list.screen(undefined));
    await frames();
    list.renders.clear();

    // A page of older rows shifts every index by 200.
    list.source.replaceData([...range(-200, 0), ...range(0, 300)]);
    await frames(4);
    const rerendered = [...list.renders.keys()].filter((n) => n >= 0);
    const total = [...list.renders.values()].reduce((a, b) => a + b, 0);
    console.log(
      `[render-count] prepend 200 rows: ${total} row renders, ${rerendered.length} existing rows re-rendered`,
    );
    expect(rerendered).toEqual([]);
    // The visible row was not re-rendered, yet its index is current.
    expect(list.indices.get(40)!()).toBe(240);
  });
});
