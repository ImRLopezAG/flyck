import { createRef, type ReactElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { renderedLists, type ListDataSource } from "../test/stubs/nitro-ui-renderer";
import { List, useRecyclingState, type ListRef, type ListScrollEvent } from "./List";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Message = { id: string; text: string; kind?: "photo" };
const messages = (count: number, from = 0): Message[] =>
  Array.from({ length: count }, (_, index) => ({ id: `m${from + index}`, text: `message ${from + index}` }));

let renderer: ReactTestRenderer | undefined;
const native = {
  scrollToOffset: vi.fn<(offset: number, animated: boolean) => void>(),
  setAnchorItemId: vi.fn<(id: string | undefined, alignment?: number) => void>(),
  setHorizontal: () => {},
};

beforeEach(() => {
  renderedLists.length = 0;
  native.scrollToOffset.mockClear();
  native.setAnchorItemId.mockClear();
});
afterEach(() => {
  act(() => renderer?.unmount());
  renderer = undefined;
});

function mount(node: ReactElement) {
  act(() => {
    renderer = create(node);
  });
  const props = renderedLists.at(-1)!;
  (props.flyckListHandle as { current: unknown }).current = native;
  return props;
}
const last = () => renderedLists.at(-1)!;
const source = () => last().dataSource as ListDataSource;
const rows = () =>
  source()
    .getSnapshot()
    .entries.map((entry) => entry.item);
const scroll = (event: Partial<ListScrollEvent> & { y: number; content: number; viewport?: number }) =>
  act(() =>
    (last().onScroll as (event: ListScrollEvent) => void)({
      contentOffset: { x: 0, y: event.y },
      contentSize: { width: 400, height: event.content },
      layoutMeasurement: { width: 400, height: event.viewport ?? 800 },
      firstVisibleIndex: event.firstVisibleIndex ?? 0,
      lastVisibleIndex: event.lastVisibleIndex ?? 0,
    }),
  );

describe("List with FlashList / Legend List props", () => {
  test("data + renderItem + keyExtractor + getItemType build typed, keyed rows", () => {
    const data: Message[] = [
      { id: "a", text: "hi" },
      { id: "b", text: "pic", kind: "photo" },
    ];
    mount(
      <List
        data={data}
        keyExtractor={(item) => `k-${item.id}`}
        getItemType={(item) => item.kind ?? "text"}
        renderItem={({ item }) => <text>{item.text}</text>}
      />,
    );
    expect(rows().map((row) => [row.type, row.key])).toEqual([
      ["t:text", "k-a"],
      ["t:photo", "k-b"],
    ]);
    expect(JSON.stringify(renderer!.toJSON())).toContain("pic");
  });

  test("keys default to item.id, then the index", () => {
    mount(<List data={[{ id: 7 }, "plain"]} renderItem={() => null} />);
    expect(rows().map((row) => row.key)).toEqual(["7", "1"]);
  });

  test("renderItem gets item, index, getIndex, target and extraData; header shifts no data index", () => {
    const seen: unknown[] = [];
    mount(
      <List
        data={messages(2)}
        extraData="x"
        ListHeaderComponent={<text>header</text>}
        renderItem={({ item, index, getIndex, target, extraData }) => {
          seen.push([item.id, index, getIndex(), target, extraData]);
          return null;
        }}
      />,
    );
    expect(seen).toEqual([
      ["m0", 0, 0, "Cell", "x"],
      ["m1", 1, 1, "Cell", "x"],
    ]);
  });

  test("header, footer, empty and separators render as rows", () => {
    const Separator = ({ leadingItem, trailingItem }: { leadingItem: Message; trailingItem: Message }) => (
      <text>{`sep ${leadingItem.id}-${trailingItem.id}`}</text>
    );
    mount(
      <List
        data={messages(2)}
        ListHeaderComponent={() => <text>head</text>}
        ListFooterComponent={<text>foot</text>}
        ListEmptyComponent={<text>empty</text>}
        ItemSeparatorComponent={Separator}
        renderItem={({ item }) => <text>{item.id}</text>}
      />,
    );
    const json = JSON.stringify(renderer!.toJSON());
    expect(json).toContain("head");
    expect(json).toContain("foot");
    expect(json).toContain("sep m0-m1");
    expect(json).not.toContain("sep m1");
    expect(json).not.toContain("empty");
    act(() => renderer!.update(<List data={[]} ListEmptyComponent={<text>empty</text>} renderItem={() => null} />));
    expect(JSON.stringify(renderer!.toJSON())).toContain("empty");
  });

  test("getFixedItemSize gives every row an exact height, separators included", () => {
    mount(
      <List
        data={messages(2)}
        getFixedItemSize={() => 40}
        itemSeparatorSize={1}
        ItemSeparatorComponent={() => null}
        ListHeaderComponent={<text>head</text>}
        headerSize={20}
        renderItem={() => null}
      />,
    );
    expect(rows().map((row) => row.height)).toEqual([20, 41, 40]);
  });

  test("a prepended page keeps retained rows' versions, so they do not re-render", () => {
    let renders = 0;
    const page = messages(3, 10);
    mount(
      <List
        data={page}
        renderItem={() => {
          renders++;
          return null;
        }}
      />,
    );
    const versions = source()
      .getSnapshot()
      .entries.map((entry) => entry.version);
    act(() => renderer!.update(<List data={[...messages(2), ...page]} renderItem={() => null} />));
    const after = source()
      .getSnapshot()
      .entries.slice(2)
      .map((entry) => entry.version);
    expect(after).toEqual(versions);
    expect(renders).toBe(3);
  });

  test("onEndReached and onStartReached fire once per content length within their thresholds", () => {
    const onEndReached = vi.fn();
    const onStartReached = vi.fn();
    mount(
      <List
        data={messages(50)}
        onEndReached={onEndReached}
        onEndReachedThreshold={0.5}
        onStartReached={onStartReached}
        onStartReachedThreshold={0.25}
        renderItem={() => null}
      />,
    );
    scroll({ y: 1000, content: 4000 });
    expect(onEndReached).not.toHaveBeenCalled();
    expect(onStartReached).not.toHaveBeenCalled();
    scroll({ y: 2900, content: 4000 });
    scroll({ y: 2950, content: 4000 });
    expect(onEndReached).toHaveBeenCalledTimes(1);
    expect(onEndReached).toHaveBeenCalledWith({ distanceFromEnd: 300 });
    scroll({ y: 2950, content: 5000 });
    expect(onEndReached).toHaveBeenCalledTimes(1);
    scroll({ y: 100, content: 5000 });
    expect(onStartReached).toHaveBeenCalledWith({ distanceFromStart: 100 });
  });

  test("only subscribes to native scroll events while a consumer needs them", () => {
    const data = messages(10);
    const renderItem = () => null;
    mount(<List data={data} renderItem={renderItem} initialScrollAtEnd />);
    expect(last().onScroll).toBeUndefined();
    const first = vi.fn();
    const second = vi.fn();
    act(() => renderer!.update(<List data={data} renderItem={renderItem} onScroll={first} />));
    const listener = last().onScroll;
    scroll({ y: 1, content: 1000 });
    act(() => renderer!.update(<List data={data} renderItem={renderItem} onScroll={second} />));
    expect(last().onScroll).toBe(listener);
    scroll({ y: 2, content: 1000 });
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    act(() => renderer!.update(<List data={data} renderItem={renderItem} />));
    expect(last().onScroll).toBeUndefined();
  });

  test("reuses a visible range across frames and invalidates it when data changes", () => {
    const data = messages(10);
    const changed = vi.fn();
    const render = (items: Message[]) => <List data={items} renderItem={() => null} onViewableItemsChanged={changed} />;
    mount(render(data));
    const row = rows()[0]!;
    const key = vi.fn(() => "m0");
    Object.defineProperty(row, "key", { get: key });
    for (let y = 0; y < 60; y++) scroll({ y, content: 1000, lastVisibleIndex: 8 });
    expect(key).toHaveBeenCalledTimes(1);
    const next = [messages(1, 20)[0]!, ...data.slice(1)];
    act(() => renderer!.update(render(next)));
    scroll({ y: 60, content: 1000, lastVisibleIndex: 8 });
    expect(changed).toHaveBeenCalledTimes(2);
    expect(changed.mock.calls[1]![0].changed).toMatchObject([
      { key: "m20", isViewable: true },
      { key: "m0", isViewable: false },
    ]);
  });

  test("onLoad reports once, when rows first become visible", () => {
    const onLoad = vi.fn();
    mount(<List data={messages(3)} onLoad={onLoad} renderItem={() => null} />);
    scroll({ y: 0, content: 0, firstVisibleIndex: -1, lastVisibleIndex: -1 });
    expect(onLoad).not.toHaveBeenCalled();
    scroll({ y: 0, content: 300, lastVisibleIndex: 2 });
    scroll({ y: 1, content: 300, lastVisibleIndex: 2 });
    expect(onLoad).toHaveBeenCalledTimes(1);
  });

  test("onViewableItemsChanged reports items entering and leaving, skipping the header", () => {
    const onViewableItemsChanged = vi.fn();
    mount(
      <List
        data={messages(10)}
        ListHeaderComponent={<text>h</text>}
        onViewableItemsChanged={onViewableItemsChanged}
        renderItem={() => null}
      />,
    );
    scroll({ y: 0, content: 1000, firstVisibleIndex: 0, lastVisibleIndex: 2 });
    expect(onViewableItemsChanged.mock.calls[0]![0].viewableItems.map((token: { key: string }) => token.key)).toEqual([
      "m0",
      "m1",
    ]);
    scroll({ y: 50, content: 1000, firstVisibleIndex: 2, lastVisibleIndex: 3 });
    const { changed } = onViewableItemsChanged.mock.calls[1]![0];
    expect(
      changed.map((token: { key: string; isViewable: boolean; index: number }) => [
        token.key,
        token.isViewable,
        token.index,
      ]),
    ).toEqual([
      ["m2", true, 2],
      ["m0", false, 0],
    ]);
  });

  test("viewability without thresholds reads only the visible rows, including after an append", () => {
    const data = messages(100);
    const onViewableItemsChanged = vi.fn();
    const render = (items: Message[]) => (
      <List
        data={items}
        getFixedItemSize={() => 100}
        onViewableItemsChanged={onViewableItemsChanged}
        renderItem={() => null}
      />
    );
    mount(render(data));
    const read = vi.fn(() => 100);
    Object.defineProperty(rows()[0]!, "height", { get: read });
    scroll({ y: 9000, content: 10000, firstVisibleIndex: 90, lastVisibleIndex: 97 });
    act(() => renderer!.update(render([...data, ...messages(1, 100)])));
    scroll({ y: 9300, content: 10100, firstVisibleIndex: 93, lastVisibleIndex: 100 });
    expect(onViewableItemsChanged).toHaveBeenCalledTimes(2);
    expect(read).not.toHaveBeenCalled();
  });

  test("itemVisiblePercentThreshold uses exact sizes", () => {
    const onViewableItemsChanged = vi.fn();
    mount(
      <List
        data={messages(10)}
        getFixedItemSize={() => 100}
        viewabilityConfig={{ itemVisiblePercentThreshold: 50 }}
        onViewableItemsChanged={onViewableItemsChanged}
        renderItem={() => null}
      />,
    );
    // Viewport 250 at offset 60: m0 shows 40%, m1 100%, m2 100%, m3 10%.
    scroll({ y: 60, content: 1000, viewport: 250, firstVisibleIndex: 0, lastVisibleIndex: 3 });
    const keys = onViewableItemsChanged.mock.calls[0]![0].viewableItems.map((token: { key: string }) => token.key);
    expect(keys).toEqual(["m1", "m2"]);
    // The same native range can cross a threshold as its edge rows move.
    scroll({ y: 40, content: 1000, viewport: 270, firstVisibleIndex: 0, lastVisibleIndex: 3 });
    expect(onViewableItemsChanged.mock.calls[1]![0].changed).toMatchObject([{ key: "m0", isViewable: true }]);
  });

  test("rows added one at a time, at either end, are inserted into the rows already there", () => {
    let data = messages(3, 1);
    mount(<List data={data} ListHeaderComponent={() => null} renderItem={() => null} />);
    const versions = () =>
      source()
        .getSnapshot()
        .entries.map((entry) => entry.version);
    const before = versions();
    for (const next of [
      [...data, ...messages(1, 4)],
      [...messages(1, 0), ...data, ...messages(1, 4)],
      [...messages(1, 0), ...data, ...messages(2, 4)],
    ]) {
      data = next;
      act(() => renderer!.update(<List data={data} ListHeaderComponent={() => null} renderItem={() => null} />));
    }
    expect(rows().map((row) => row.key)).toEqual(["h", "m0", "m1", "m2", "m3", "m4", "m5"]);
    // The rows that were there keep their versions, so they do not render again.
    expect(versions().slice(2, 5)).toEqual(before.slice(1));
  });

  test("maintainScrollAtEnd pins the new last row when data arrives at the end, not away from it", () => {
    const data = messages(20);
    mount(<List data={data} maintainScrollAtEnd renderItem={() => null} />);
    scroll({ y: 1200, content: 2000 });
    act(() =>
      renderer!.update(<List data={[...data, ...messages(1, 20)]} maintainScrollAtEnd renderItem={() => null} />),
    );
    expect(native.setAnchorItemId).toHaveBeenLastCalledWith(JSON.stringify(["t:", "m20"]), expect.closeTo(1, 5));
    native.setAnchorItemId.mockClear();
    scroll({ y: 200, content: 2100 });
    act(() =>
      renderer!.update(<List data={[...data, ...messages(2, 20)]} maintainScrollAtEnd renderItem={() => null} />),
    );
    expect(native.setAnchorItemId).not.toHaveBeenCalled();
  });

  test("FlashList's autoscrollToBottomThreshold turns on the same behaviour", () => {
    const data = messages(5);
    const mvcp = { autoscrollToBottomThreshold: 0.2 };
    mount(<List data={data} maintainVisibleContentPosition={mvcp} renderItem={() => null} />);
    scroll({ y: 1050, content: 2000 }); // 150 from the end, within 0.2 × 800
    act(() =>
      renderer!.update(
        <List data={[...data, ...messages(1, 5)]} maintainVisibleContentPosition={mvcp} renderItem={() => null} />,
      ),
    );
    expect(native.setAnchorItemId).toHaveBeenCalledTimes(1);
  });

  test("initialScrollIndex and initialScrollAtEnd anchor the first layout", () => {
    mount(<List data={messages(10)} initialScrollIndex={{ index: 4, viewPosition: 0.5 }} renderItem={() => null} />);
    expect(last().anchorItem).toEqual({ type: "t:", key: "m4", alignment: 0.5 });
    act(() => renderer!.unmount());
    mount(<List data={messages(10)} initialScrollAtEnd renderItem={() => null} />);
    expect(last().anchorItem).toEqual({ type: "t:", key: "m9", alignment: 1 });
  });

  test("the ref scrolls by exact offsets when sizes are known, and by anchor when not", async () => {
    const ref = createRef<ListRef<Message>>();
    const data = messages(10);
    mount(
      <List
        ref={ref}
        data={data}
        getFixedItemSize={() => 50}
        contentContainerStyle={{ paddingVertical: 10 }}
        renderItem={() => null}
      />,
    );
    scroll({ y: 0, content: 520, viewport: 200 });
    void ref.current!.scrollToIndex({ index: 4, animated: false });
    expect(native.scrollToOffset).toHaveBeenLastCalledWith(200, false);
    void ref.current!.scrollToIndex({ index: 4, viewPosition: 1, viewOffset: 5 });
    // 200 − 1 × (200 − 20 − 50) − 5
    expect(native.scrollToOffset).toHaveBeenLastCalledWith(65, true);
    ref.current!.scrollToItem({ item: data[2]!, animated: false });
    expect(native.scrollToOffset).toHaveBeenLastCalledWith(100, false);
    ref.current!.scrollToOffset({ offset: 33 });
    expect(native.scrollToOffset).toHaveBeenLastCalledWith(33, true);
    ref.current!.scrollToEnd({ animated: true });
    expect(native.scrollToOffset).toHaveBeenLastCalledWith(320, true);
    ref.current!.scrollToTop();
    expect(native.scrollToOffset).toHaveBeenLastCalledWith(0, true);
    expect(ref.current!.getState()).toMatchObject({ contentLength: 520, scrollLength: 200 });

    act(() => renderer!.unmount());
    const unsized = createRef<ListRef<Message>>();
    mount(<List ref={unsized} data={data} renderItem={() => null} />);
    void unsized.current!.scrollToIndex({ index: 3, viewPosition: 0.5 });
    expect(native.setAnchorItemId).toHaveBeenLastCalledWith(JSON.stringify(["t:", "m3"]), 0.5);
    unsized.current!.scrollToEnd();
    expect(native.setAnchorItemId).toHaveBeenLastCalledWith(JSON.stringify(["t:", "m9"]), expect.closeTo(1, 5));
  });

  test("refreshing/onRefresh/progressViewOffset map to the native refresh control; contentContainerStyle to padding", () => {
    const onRefresh = () => {};
    mount(
      <List
        data={[]}
        refreshing
        onRefresh={onRefresh}
        progressViewOffset={12}
        contentContainerStyle={{ padding: 4, paddingTop: 9 }}
        renderItem={() => null}
      />,
    );
    expect(last().refreshControl).toEqual({
      onRefresh,
      refreshing: true,
      progressViewOffset: 12,
      tintColor: undefined,
    });
    expect(last().contentPadding).toEqual({ top: 9, bottom: 4, left: 4, right: 4 });
  });

  test("deprecated contentPadding and refreshControl still work", () => {
    const refreshControl = { onRefresh: () => {}, refreshing: false };
    mount(<List data={[]} contentPadding={{ top: 3 }} refreshControl={refreshControl} renderItem={() => null} />);
    expect(last().contentPadding).toEqual({ top: 3 });
    expect(last().refreshControl).toBe(refreshControl);
  });

  test("alignItemsAtEnd pads short content down to the bottom", () => {
    mount(<List data={messages(2)} alignItemsAtEnd renderItem={() => null} />);
    scroll({ y: 0, content: 300, viewport: 800 });
    expect(last().contentPadding).toEqual({ top: 500 });
    // The reported content includes that padding: 500 + 800 of rows fill the list.
    scroll({ y: 0, content: 1300, viewport: 800 });
    expect(last().contentPadding).toBeUndefined();
  });

  test("useRecyclingState resets when the cell shows another item", () => {
    const states: string[] = [];
    function Row({ id }: { id: string }) {
      const [value, setValue] = useRecyclingState(() => `fresh ${id}`);
      states.push(value);
      if (value === `fresh ${id}` && id === "m0") setValue("edited");
      return null;
    }
    mount(<List data={messages(1)} renderItem={({ item }) => <Row id={item.id} />} />);
    expect(states).toContain("edited");
  });
});
