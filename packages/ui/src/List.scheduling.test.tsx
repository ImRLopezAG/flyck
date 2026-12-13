import type { ReactElement } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, test, vi } from "vite-plus/test";
import { renderedLists, type ListDataSource } from "../test/stubs/nitro-ui-renderer";
import { createFrameScheduler, setFrameScheduler, type FrameScheduler } from "./frameScheduler";
import { List, type ListBindInfo, type ListScrollEvent } from "./List";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Message = { id: string; text: string };
const messages = (count: number, from = 0): Message[] =>
  Array.from({ length: count }, (_, index) => ({ id: `m${from + index}`, text: `message ${from + index}` }));

let renderer: ReactTestRenderer | undefined;
let time = 0;
let frame: ((time: number) => void) | undefined;
const timers: { at: number; run: () => void }[] = [];
let scheduler: FrameScheduler;

const native = {
  refreshRate: 120,
  setHorizontal: () => {},
  setPrewarmRowsPerType: vi.fn<(count: number) => void>(),
  setRenderAheadScale: vi.fn<(scale: number) => void>(),
  setOnMemoryPressure: vi.fn<(callback: ((level: number) => void) | undefined) => void>(),
};

/** Advances the fake clock, firing due recovery timers. */
function advance(ms: number) {
  const end = time + ms;
  for (;;) {
    timers.sort((a, b) => a.at - b.at);
    const next = timers[0];
    if (next === undefined || next.at > end) break;
    timers.shift();
    time = next.at;
    act(() => next.run());
  }
  time = end;
}

function runFrame() {
  time += 1000 / scheduler.refreshRate;
  const callback = frame;
  frame = undefined;
  act(() => callback?.(time));
}

beforeEach(() => {
  renderedLists.length = 0;
  time = 0;
  frame = undefined;
  timers.length = 0;
  native.refreshRate = 120;
  native.setPrewarmRowsPerType.mockClear();
  native.setRenderAheadScale.mockClear();
  native.setOnMemoryPressure.mockClear();
  scheduler = createFrameScheduler({
    now: () => time,
    requestFrame: (callback) => {
      frame = callback;
    },
    setTimer: (run, ms) => timers.push({ at: time + ms, run }),
    clearTimer: () => {},
  });
  setFrameScheduler(scheduler);
});
afterEach(() => {
  act(() => renderer?.unmount());
  renderer = undefined;
  setFrameScheduler(undefined);
});

function mount(node: ReactElement) {
  act(() => {
    renderer = create(node);
  });
  (renderedLists.at(-1)!.flyckListHandle as { current: unknown }).current = native;
}
const update = (node: ReactElement) => act(() => renderer!.update(node));
const source = () => renderedLists.at(-1)!.dataSource as ListDataSource;
const entries = () => source().getSnapshot().entries;
const keys = () => entries().map((entry) => entry.item.key);
const bind = (info: Partial<ListBindInfo>) =>
  act(() =>
    (renderedLists.at(-1)!.onBind as (info: ListBindInfo) => void)({
      type: "t:",
      index: 0,
      durationMs: 1,
      created: false,
      ...info,
    }),
  );

describe("incremental updates", () => {
  test("an edited row rebuilds that row alone; the others keep their versions", () => {
    const data = messages(1000);
    const keyExtractor = vi.fn((item: Message) => item.id);
    const getItemType = vi.fn(() => "text");
    const element = (items: Message[]) => (
      <List data={items} keyExtractor={keyExtractor} getItemType={getItemType} renderItem={() => null} />
    );
    mount(element(data));
    const before = entries().map((entry) => entry.version);
    keyExtractor.mockClear();
    getItemType.mockClear();
    const edited = [...data];
    edited[500] = { id: "m500", text: "edited" };
    update(element(edited));
    expect(keyExtractor).toHaveBeenCalledTimes(1);
    expect(getItemType).toHaveBeenCalledTimes(1);
    const after = entries().map((entry) => entry.version);
    expect(after.filter((version, index) => version !== before[index])).toHaveLength(1);
    expect(after[500]).not.toBe(before[500]);
  });

  test("a new array with the same items sends nothing", () => {
    const data = messages(50);
    mount(<List data={data} renderItem={() => null} />);
    const before = entries();
    update(<List data={[...data]} renderItem={() => null} />);
    expect(entries()).toBe(before);
  });

  test("a reorder rebuilds only the rows between the moved ends, with the right keys and versions", () => {
    const data = messages(100);
    const keyExtractor = vi.fn((item: Message) => item.id);
    mount(<List data={data} keyExtractor={keyExtractor} renderItem={() => null} />);
    const versions = new Map(entries().map((entry) => [entry.item.key, entry.version]));
    keyExtractor.mockClear();
    // Move m10 to index 20.
    const moved = [...data];
    const [item] = moved.splice(10, 1);
    moved.splice(20, 0, item!);
    update(<List data={moved} keyExtractor={keyExtractor} renderItem={() => null} />);
    expect(keyExtractor).toHaveBeenCalledTimes(11);
    expect(keys()).toEqual(moved.map((message) => message.id));
    // Moved rows are the same items: their versions stay, so recycled cells do not re-render.
    for (const entry of entries()) expect(entry.version).toBe(versions.get(entry.item.key));
  });

  test("removals and insertions in the middle keep header, footer and the rest", () => {
    const data = messages(10);
    const element = (items: Message[]) => (
      <List
        data={items}
        ListHeaderComponent={<text>head</text>}
        ListFooterComponent={<text>foot</text>}
        renderItem={() => null}
      />
    );
    mount(element(data));
    const next = [...data.slice(0, 3), ...messages(2, 100), ...data.slice(6)];
    update(element(next));
    expect(keys()).toEqual(["h", ...next.map((message) => message.id), "f"]);
  });

  test("separators stay right when the item after a row changes", () => {
    const data = messages(4);
    const Separator = ({ leadingItem, trailingItem }: { leadingItem: Message; trailingItem: Message }) => (
      <text>{`sep ${leadingItem.id}-${trailingItem.id}`}</text>
    );
    const element = (items: Message[]) => (
      <List data={items} ItemSeparatorComponent={Separator} renderItem={({ item }) => <text>{item.id}</text>} />
    );
    mount(element(data));
    update(element([data[0]!, data[1]!, ...messages(1, 9), data[3]!]));
    let json = JSON.stringify(renderer!.toJSON());
    expect(json).toContain("sep m1-m9");
    expect(json).toContain("sep m9-m3");
    expect(json).not.toContain("sep m1-m2");
    // Removing the last item drops the separator under the new last row.
    update(element([data[0]!, data[1]!]));
    json = JSON.stringify(renderer!.toJSON());
    expect(json).toContain("sep m0-m1");
    expect(json).not.toContain("sep m1-");
  });

  test("rows keyed by index rebuild in full when the rows after a change shift", () => {
    mount(<List data={["a", "b", "c"]} renderItem={() => null} />);
    update(<List data={["x", "a", "b", "c"]} renderItem={() => null} />);
    expect(keys()).toEqual(["0", "1", "2", "3"]);
    update(<List data={["x", "b", "c"]} renderItem={() => null} />);
    expect(keys()).toEqual(["0", "1", "2"]);
  });

  test("shifts recompute index-dependent keys and sizes", () => {
    const element = (data: string[]) => (
      <List
        data={data}
        keyExtractor={(item, index) => item + index}
        getFixedItemSize={(_, index) => 20 + index}
        renderItem={() => null}
      />
    );
    mount(element(["a", "b"]));
    update(element(["x", "a", "b"]));
    expect(keys()).toEqual(["x0", "a1", "b2"]);
    update(element(["x", "b"]));
    expect(keys()).toEqual(["x0", "b1"]);
    expect(entries()[1]!.item).toMatchObject({ height: 21 });
  });

  test("a prepend checks every shifted row for index fallback", () => {
    const data = [{ id: "a" }, {}];
    mount(<List data={data} renderItem={() => null} />);
    update(<List data={[{ id: "x" }, ...data]} renderItem={() => null} />);
    expect(keys()).toEqual(["x", "a", "2"]);
  });

  test("a duplicate key in the changed rows falls back to a full rebuild with unique keys", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const data = messages(5);
    mount(<List data={data} renderItem={() => null} />);
    update(<List data={[data[0]!, { id: "m3", text: "dupe" }, ...data.slice(2)]} renderItem={() => null} />);
    expect(new Set(keys()).size).toBe(5);
    warn.mockRestore();
  });

  test("going to and from empty shows and hides the empty component", () => {
    const element = (items: Message[]) => (
      <List data={items} ListEmptyComponent={<text>empty</text>} renderItem={({ item }) => <text>{item.id}</text>} />
    );
    mount(element(messages(2)));
    update(element([]));
    expect(keys()).toEqual(["e"]);
    update(element(messages(1)));
    expect(keys()).toEqual(["m0"]);
  });
});

describe("pressure", () => {
  test("fast recycled binds reach the timing callback without reading the native refresh rate", () => {
    const onBind = vi.fn();
    mount(<List data={messages(3)} renderItem={() => null} onBind={onBind} />);
    const readRate = vi.fn(() => 60);
    (renderedLists.at(-1)!.flyckListHandle as { current: unknown }).current = {
      ...native,
      get refreshRate() {
        return readRate();
      },
    };
    for (let index = 0; index < 3; index++) bind({ index, durationMs: 1 });
    expect(onBind).toHaveBeenCalledTimes(3);
    expect(readRate).not.toHaveBeenCalled();
  });

  test("binds over budget raise pressure at 120 Hz, but the same binds fit 60 Hz", () => {
    mount(<List data={messages(3)} renderItem={() => null} />);
    native.refreshRate = 60;
    for (let index = 0; index < 10; index++) bind({ durationMs: 12 });
    expect(scheduler.pressure()).toBe(0);
    native.refreshRate = 120;
    for (let index = 0; index < 3; index++) bind({ durationMs: 12 });
    expect(scheduler.refreshRate).toBe(120);
    expect(scheduler.pressure()).toBe(1);
  });

  test("binds that created a cell's views do not count, and adaptToPressure={false} feeds nothing", () => {
    mount(<List data={messages(3)} renderItem={() => null} />);
    for (let index = 0; index < 10; index++) bind({ durationMs: 30, created: true });
    expect(scheduler.pressure()).toBe(0);
    update(<List data={messages(3)} renderItem={() => null} adaptToPressure={false} />);
    expect(renderedLists.at(-1)!.onBind).toBeUndefined();
  });

  test("render-ahead shrinks with pressure and comes back after recovery", () => {
    mount(<List data={messages(3)} renderItem={() => null} prewarmRowsPerType={3} />);
    // The handle arrives with the native view; the next commit sends the requested count.
    update(<List data={messages(3)} renderItem={() => null} prewarmRowsPerType={2} />);
    expect(native.setPrewarmRowsPerType).toHaveBeenLastCalledWith(2);
    for (let index = 0; index < 3; index++) bind({ durationMs: 20 });
    expect(native.setRenderAheadScale).toHaveBeenLastCalledWith(0.5);
    expect(native.setPrewarmRowsPerType).toHaveBeenLastCalledWith(1);
    for (let index = 0; index < 5; index++) bind({ durationMs: 20 });
    expect(native.setRenderAheadScale).toHaveBeenLastCalledWith(0);
    expect(native.setPrewarmRowsPerType).toHaveBeenLastCalledWith(0);
    advance(750);
    expect(native.setRenderAheadScale).toHaveBeenLastCalledWith(0.5);
    advance(750);
    expect(native.setRenderAheadScale).toHaveBeenLastCalledWith(1);
    expect(native.setPrewarmRowsPerType).toHaveBeenLastCalledWith(2);
  });

  test("a native memory warning reaches the shared scheduler and clears with time", () => {
    mount(<List data={messages(3)} renderItem={() => null} />);
    // Re-run the effects now that the handle is set, as a real mount does.
    update(<List data={messages(3)} renderItem={() => null} adaptToPressure={false} />);
    update(<List data={messages(3)} renderItem={() => null} />);
    const callback = native.setOnMemoryPressure.mock.calls.at(-1)![0]!;
    act(() => callback(2));
    expect(scheduler.stats().sources).toEqual({ memory: 2 });
    expect(native.setRenderAheadScale).toHaveBeenLastCalledWith(0);
    advance(10_000);
    expect(scheduler.pressure()).toBe(0);
    expect(native.setRenderAheadScale).toHaveBeenLastCalledWith(1);
    act(() => renderer!.unmount());
    renderer = undefined;
    expect(native.setOnMemoryPressure).toHaveBeenLastCalledWith(undefined);
  });

  test("viewability waits for a frame slice under pressure and reports the latest range once", () => {
    const onViewableItemsChanged = vi.fn();
    mount(<List data={messages(20)} renderItem={() => null} onViewableItemsChanged={onViewableItemsChanged} />);
    const scroll = (first: number, last: number) =>
      act(() =>
        (renderedLists.at(-1)!.onScroll as (event: ListScrollEvent) => void)({
          contentOffset: { x: 0, y: first * 50 },
          contentSize: { width: 400, height: 1000 },
          layoutMeasurement: { width: 400, height: 200 },
          firstVisibleIndex: first,
          lastVisibleIndex: last,
        }),
      );
    scroll(0, 3);
    expect(onViewableItemsChanged).toHaveBeenCalledTimes(1);
    scheduler.reportPressure("thermal", 1, { recoverAfterMs: 0 });
    scroll(1, 4);
    scroll(2, 5);
    expect(onViewableItemsChanged).toHaveBeenCalledTimes(1);
    runFrame();
    expect(onViewableItemsChanged).toHaveBeenCalledTimes(2);
    const latest = onViewableItemsChanged.mock.calls[1]![0] as { viewableItems: { key: string }[] };
    expect(latest.viewableItems.map((token) => token.key)).toEqual(["m2", "m3", "m4", "m5"]);
  });
});
