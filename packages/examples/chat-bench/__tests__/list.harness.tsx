import { useLayoutEffect, useRef } from "react";
import { describe, expect, it, render, waitFor } from "nitro-ui-harness";
import { List, simulateListTouch } from "@flyck/ui";
import {
  createListDataSource,
  Text,
  View,
  type ListDataSource,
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
  const source = createListDataSource<Rows>({ isContentEqualByType: { row: (a, b) => a.data.n === b.data.n } });
  source.replaceData(items);
  const rows = new Map<number, ViewRef>();
  const scroll = { y: Number.NaN };
  const onScroll = (event: ScrollEvent) => {
    scroll.y = event.contentOffset.y;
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
      <View ref={ref} layout={{ flex: 1, justifyContent: "center", paddingHorizontal: 12 }}>
        <Text>{`row ${n}`}</Text>
      </View>
    );
  }
  const renderers: ListRenderers<Rows> = { row: ({ item }) => <Row n={item.data.n} /> };
  const screen = (anchor: Anchor) => (
    <List dataSource={source} renderers={renderers} anchorItem={anchor} onScroll={onScroll} layout={{ flex: 1 }} />
  );
  const top = (n: number) => rows.get(n)?.getFrameInWindow().y;
  return { source, screen, scroll, top };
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
});
