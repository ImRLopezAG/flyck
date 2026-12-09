import type { ReactElement } from "react";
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
        simulateTouch(touching: boolean) {
          this.record.touching = touching;
        }
      };
    },
  },
}));

const { List, simulateListTouch } = await import("./List");
const { List: NitroList } = await import("nitro-ui-renderer");

type Rendered = ReactElement<Record<string, unknown>>;
const render = (props: Record<string, unknown>) =>
  (List as unknown as (props: Record<string, unknown>) => Rendered)(props);

describe("flyck List", () => {
  beforeEach(() => {
    created.length = 0;
  });

  test("renders NitroUI's List with every prop, plus the marker that selects flyck's native view", () => {
    const element = render({ dataSource: "source", renderers: {}, anchorItem: { type: "row", key: "1" } });
    expect(element.type).toBe(NitroList);
    expect(element.props).toEqual({
      dataSource: "source",
      renderers: {},
      anchorItem: { type: "row", key: "1" },
      flyckNativeList: true,
    });
  });

  test("the ListView factory builds flyck's view for a flyck List and NitroUI's for any other", () => {
    render({});
    const factory = registry.factories.get("ListView")!;
    factory({ horizontal: true, flyckNativeList: true });
    factory({ horizontal: false });
    expect(created).toEqual([
      { name: "flyck_ui.FlyckListView", horizontal: true },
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
