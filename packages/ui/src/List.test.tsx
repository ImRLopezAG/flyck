import { beforeEach, describe, expect, test, vi } from "vite-plus/test";

// The List routes its own instances to flyck's native view through NitroUI's view registry.
const registry = vi.hoisted(() => ({ factories: new Map<string, (props: Record<string, unknown>) => unknown>() }));
const created = vi.hoisted(() => [] as { name: string; horizontal?: boolean; touching?: boolean }[]);

vi.mock("nitro-ui-renderer", async (original) => ({
  ...(await original<Record<string, unknown>>()),
  registerView: (name: string, factory: (props: Record<string, unknown>) => unknown) => {
    registry.factories.set(name, factory);
    return name;
  },
}));

vi.mock("nitro-core", () => ({
  NitroModules: {
    getHybridClass(name: string) {
      return class {
        readonly record = { name } as (typeof created)[number];
        constructor(queueMicrotask: unknown) {
          expect(queueMicrotask).toBe(globalThis.queueMicrotask);
          created.push(this.record);
        }
        setHorizontal(horizontal: boolean) {
          this.record.horizontal = horizontal;
        }
        setOnScroll() {}
        simulateTouch(touching: boolean) {
          this.record.touching = touching;
        }
      };
    },
  },
}));

const { List, simulateListTouch } = await import("./List");
const { ListDataSource, renderedLists } = await import("../test/stubs/nitro-ui-renderer");
const testRenderer = await import("react-test-renderer");
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** Installs the factory, as the first List render does. */
const render = (_props: Record<string, unknown>) =>
  testRenderer.act(() => {
    testRenderer.create(<List data={[]} renderItem={() => null} />);
  });

describe("flyck List", () => {
  beforeEach(() => {
    created.length = 0;
  });

  test("a data-source List renders NitroUI's List with its props, plus the marker that selects flyck's native view", () => {
    const { create, act } = testRenderer;
    const source = new ListDataSource();
    act(() => {
      create(<List dataSource={source as never} renderers={{}} anchorItem={{ type: "row", key: "1" } as never} />);
    });
    const props = renderedLists.at(-1)!;
    expect(props.dataSource).toBe(source);
    expect(props.anchorItem).toEqual({ type: "row", key: "1" });
    expect(props.flyckNativeList).toBe(true);
    expect(props.flyckListHandle).toEqual({ current: undefined });
  });

  test("binds are timed while onBind is set or the list adapts to pressure, and reach onBind as measured", () => {
    const { create, act } = testRenderer;
    const source = new ListDataSource();
    act(() => {
      create(<List dataSource={source as never} renderers={{}} adaptToPressure={false} />);
    });
    // Unit tests run without __DEV__, so the debug monitor is off: no timing at all.
    expect(renderedLists.at(-1)!.onBind).toBeUndefined();
    expect(renderedLists.at(-1)!.adaptToPressure).toBeUndefined();
    act(() => {
      create(<List dataSource={source as never} renderers={{}} />);
    });
    // By default binds feed the shared frame scheduler.
    expect(renderedLists.at(-1)!.onBind).toBeTypeOf("function");
    const seen: unknown[] = [];
    act(() => {
      create(<List dataSource={source as never} renderers={{}} onBind={(info) => seen.push(info)} />);
    });
    const onBind = renderedLists.at(-1)!.onBind as (info: unknown) => void;
    const info = { type: "photo", index: 3, durationMs: 4.2, created: true };
    onBind(info);
    expect(seen).toEqual([info]);
    expect(renderedLists.at(-1)!.prewarmRowsPerType).toBeUndefined();
  });

  test("the ListView factory builds flyck's view for a flyck List and NitroUI's for any other", () => {
    render({});
    const factory = registry.factories.get("ListView")!;
    factory({ horizontal: true, flyckNativeList: true });
    factory({ horizontal: false });
    expect(created).toEqual([
      { name: "flyck_list.FlyckListView", horizontal: true },
      { name: "renderer.ListView", horizontal: false },
    ]);
  });

  test("installs the factory once", () => {
    const before = registry.factories.get("ListView");
    render({});
    render({});
    expect(registry.factories.get("ListView")).toBe(before);
  });

  test("simulateListTouch reaches the newest flyck list only", () => {
    const factory = registry.factories.get("ListView")!;
    factory({ horizontal: false, flyckNativeList: true });
    factory({ horizontal: false });
    simulateListTouch(true);
    expect(created.map((entry) => entry.touching)).toEqual([true, undefined]);
  });
});
