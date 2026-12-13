import { describe, expect, test, vi } from "vite-plus/test";
import { createWidget, Gauge, HStack, Link, ProgressView, Spacer, Text, VStack, type StandardSchemaV1 } from "./index";
import { renderLayout } from "./render";
import { createWidgetStore, type WidgetHost } from "./store";

const url = (target: { to?: string; params?: Record<string, string> }) =>
  `app://${(target.to ?? "/").replace(/\$(\w+)/g, (_, name: string) => target.params?.[name] ?? "")}?flyckSource=widget`;
const options = { url: url as never };

describe("renderLayout", () => {
  test("renders primitives to layout nodes, dropping unset props", () => {
    const layout = renderLayout(
      <VStack spacing={4}>
        <Text font="caption" color="secondary">
          Next order
        </Text>
        <Text font="title" weight="bold">
          {12} min
        </Text>
        <Spacer />
        <HStack alignment="bottom" background="theme.card">
          <Gauge value={30} max={40} label="Steps" color="green" style="circular" />
          <ProgressView value={0.25} />
        </HStack>
      </VStack>,
      options,
    );
    expect(layout).toEqual({
      type: "vstack",
      spacing: 4,
      children: [
        { type: "text", text: "Next order", font: "caption", color: "secondary" },
        { type: "text", text: "12 min", font: "title", weight: "bold" },
        { type: "spacer" },
        {
          type: "hstack",
          align: "bottom",
          background: "theme.card",
          children: [
            { type: "gauge", value: 0.75, style: "circular", label: "Steps", color: "green" },
            { type: "gauge", value: 0.25, style: "linear" },
          ],
        },
      ],
    });
  });

  test("calls function components, flattens fragments, lists and conditionals", () => {
    const Row = ({ label }: { label: string }) => <Text>{label}</Text>;
    const optional = (show: boolean) => show && <Text>hidden</Text>;
    const layout = renderLayout(
      <>
        {["a", "b"].map((label) => (
          <Row key={label} label={label} />
        ))}
        {optional(false)}
        {null}
      </>,
      options,
    );
    expect(layout).toEqual({
      type: "vstack",
      children: [
        { type: "text", text: "a" },
        { type: "text", text: "b" },
      ],
    });
  });

  test("a Link becomes a node with its widget URL", () => {
    const layout = renderLayout(
      <Link to="/notes/$id" params={{ id: "7" }}>
        <Text>Open</Text>
      </Link>,
      options,
    );
    expect(layout).toEqual({
      type: "link",
      url: "app:///notes/7?flyckSource=widget",
      children: [{ type: "text", text: "Open" }],
    });
  });

  test("calls the URL resolver with its original receiver", () => {
    const resolver = {
      prefix: "demo://",
      url() {
        return this.prefix + "notes";
      },
    };
    expect(
      renderLayout(
        <Link to="/notes">
          <Text>Open</Text>
        </Link>,
        resolver,
      ),
    ).toMatchObject({ url: "demo://notes" });
  });

  test("host elements and hooks fail with a clear message", () => {
    expect(() => renderLayout(<div />, options)).toThrow("<div> can't draw in a widget");
    const Hooked = () => {
      throw new Error("Invalid hook call.");
    };
    expect(() => renderLayout(<Hooked />, options)).toThrow("no hooks, state or effects");
    expect(() =>
      renderLayout(
        <Text>
          <VStack />
        </Text>,
        options,
      ),
    ).toThrow("<Text> takes strings and numbers only");
  });

  test("the layout is plain JSON", () => {
    const layout = renderLayout(<Text color="#ff0000">x</Text>, options);
    expect(JSON.parse(JSON.stringify(layout))).toEqual(layout);
  });
});

describe("createWidget", () => {
  test("defaults the title and keeps families", () => {
    const widget = createWidget("next-order")({
      families: ["small", "medium"],
      validateData: (data: { eta: number }) => data,
      component: ({ data }) => <Text>{data.eta}</Text>,
    });
    expect(widget.title).toBe("Next Order");
    expect(widget.families).toEqual(["small", "medium"]);
  });

  test("validates with a Standard Schema", () => {
    const schema: StandardSchemaV1<{ eta: number }, { eta: number }> = {
      "~standard": {
        version: 1,
        vendor: "test",
        validate: (value) =>
          typeof (value as { eta?: unknown }).eta === "number"
            ? { value: value as { eta: number } }
            : { issues: [{ message: "eta must be a number" }] },
      },
    };
    const widget = createWidget("eta")({ families: ["small"], validateData: schema, component: () => null });
    expect(widget.validate({ eta: 3 })).toEqual({ eta: 3 });
    expect(() => widget.validate({ eta: "3" } as never)).toThrow("eta must be a number");
  });

  test("rejects an unknown family", () => {
    expect(() =>
      createWidget("x")({ families: ["huge" as "small"], validateData: (d: object) => d, component: () => null }),
    ).toThrow('unknown family "huge"');
  });
});

function harness(installed: string[] = ["TodayWidget"], stored: Record<string, string> = {}) {
  const storage = new Map(Object.entries(stored));
  const host = {
    read: (key: string) => storage.get(key),
    write: vi.fn((key: string, json: string) => void storage.set(key, json)),
    reload: vi.fn(),
    installedKinds: vi.fn(async () => installed),
    url: url as never,
    palette: () => ({ "theme.card": { light: "#ffffff", dark: "#1c1c1e" } }),
  } satisfies WidgetHost;
  const store = createWidgetStore(host);
  store.register({
    today: createWidget("today")({
      families: ["small", "medium"],
      validateData: (data: { steps: number; goal: number; note?: string }) => data,
      component: ({ data, family }) => (
        <VStack background="theme.card">
          <Text>{family === "small" ? data.steps : `${data.steps} of ${data.goal}`}</Text>
          <Gauge value={data.steps} max={data.goal} />
        </VStack>
      ),
    }),
  });
  return { host, store, storage };
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe("widget store", () => {
  test("setData renders every family, stores the payload and reloads", async () => {
    const { host, store, storage } = harness();
    store.handle("today").setData({ steps: 500, goal: 1000 });
    await tick();
    const payload = JSON.parse(storage.get("flyck.widget.today")!);
    expect(payload.v).toBe(1);
    expect(payload.data).toEqual({ steps: 500, goal: 1000 });
    expect(payload.families.small.children[0]).toEqual({ type: "text", text: "500" });
    expect(payload.families.medium.children[0]).toEqual({ type: "text", text: "500 of 1000" });
    expect(payload.palette).toEqual({ "theme.card": { light: "#ffffff", dark: "#1c1c1e" } });
    expect(host.reload).toHaveBeenCalledExactlyOnceWith("TodayWidget");
    expect(store.handle("today").data).toEqual({ steps: 500, goal: 1000 });
  });

  test("calls in one tick render and reload once, updaters chaining", async () => {
    const { host, store } = harness();
    const today = store.handle("today");
    today.setData({ steps: 1, goal: 10 });
    today.setData((previous: unknown) => ({ ...(previous as { steps: number; goal: number }), steps: 2 }));
    today.setData((previous: unknown) => ({ ...(previous as { steps: number; goal: number }), steps: 3 }));
    await tick();
    expect(host.write).toHaveBeenCalledTimes(1);
    expect(host.reload).toHaveBeenCalledTimes(1);
    expect(today.data).toEqual({ steps: 3, goal: 10 });
  });

  test("an unchanged layout is stored once and not reloaded", async () => {
    const { host, store } = harness();
    const today = store.handle("today");
    today.setData({ steps: 1, goal: 10 });
    await tick();
    today.setData({ steps: 1, goal: 10 });
    await tick();
    expect(host.write).toHaveBeenCalledTimes(1);
    // New data the layout doesn't show is stored, but the widget needs no redraw.
    today.setData({ steps: 1, goal: 10, note: "unused" });
    await tick();
    expect(host.write).toHaveBeenCalledTimes(2);
    expect(host.reload).toHaveBeenCalledTimes(1);
  });

  test("a widget nobody installed is stored without a reload", async () => {
    const { host, store } = harness([]);
    store.handle("today").setData({ steps: 1, goal: 10 });
    await tick();
    expect(host.write).toHaveBeenCalledTimes(1);
    expect(host.reload).not.toHaveBeenCalled();
    expect(await store.handle("today").isInstalled()).toBe(false);
  });

  test("data is read back from storage after a restart", async () => {
    const first = harness();
    first.store.handle("today").setData({ steps: 7, goal: 10 });
    await tick();
    const second = harness(["TodayWidget"], Object.fromEntries(first.storage));
    expect(second.store.handle("today").data).toEqual({ steps: 7, goal: 10 });
    second.store.handle("today").setData({ steps: 7, goal: 10 });
    await tick();
    expect(second.host.write).not.toHaveBeenCalled();
  });

  test("subscribers hear new data", async () => {
    const { store } = harness();
    const listener = vi.fn();
    store.subscribe("today", listener);
    store.handle("today").setData({ steps: 1, goal: 2 });
    await tick();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  test("a throwing subscriber cannot prevent persistence, redraw or later listeners", async () => {
    const { store, host } = harness();
    const listener = vi.fn();
    const report = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      store.subscribe("today", () => {
        throw new Error("listener failed");
      });
      store.subscribe("today", listener);
      store.handle("today").setData({ steps: 1, goal: 2 });
      await tick();
      expect(report).toHaveBeenCalledOnce();
      expect(listener).toHaveBeenCalledOnce();
      expect(host.write).toHaveBeenCalledOnce();
      expect(host.reload).toHaveBeenCalledOnce();
    } finally {
      report.mockRestore();
    }
  });

  test("an unknown id names the app's widgets", () => {
    const { store } = harness();
    expect(() => store.handle("nope")).toThrow('no widget "nope". The app\'s widgets are today.');
  });
});
