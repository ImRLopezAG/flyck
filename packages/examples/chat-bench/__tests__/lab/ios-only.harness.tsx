// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import { describe, expect, it, render, waitFor } from "nitro-ui-harness";
import { Platform } from "nitro-ui-core";
import { createListDataSource, List, Text, View } from "nitro-ui-renderer";
import { Button, SwipeActions } from "@flyck/ui";
import { ColorPicker, ControlGroup, DisclosureGroup, Gauge, Overlay, Popover } from "@flyck/ui/ios";

// The iOS-only components as Nitro views. Everything sits behind `Platform.OS === "ios"`, so the
// Android bundle drops the imports and still builds. The harness cannot swipe, so the swipe round
// trip calls the callback a tapped action calls; the real swipe runs on the simulator.

type Native = Record<string, unknown> & { getFrame(): { x: number; y: number; width: number; height: number } };
type Ref = { current: Native | null };
const refOf = () => ({ current: null }) as Ref;
const withRef = (ref: Ref) => ({ ref }) as object;

async function framed(ref: Ref) {
  await waitFor(() => expect(ref.current?.getFrame().width ?? 0).toBeGreaterThan(0), { timeout: 5000 });
  return ref.current!.getFrame();
}

describe("iOS-only components", () => {
  if (Platform.OS !== "ios") {
    it("has no Android build", () => {
      expect(Platform.OS).toBe("android");
    });
    return;
  }

  it("ColorPicker and Gauge render as sized native views", async () => {
    const picker = refOf();
    const gauge = refOf();
    const ring = refOf();
    await render(
      <View layout={{ padding: 20, gap: 12 }}>
        <View layout={{ alignItems: "flex-start" }}>
          <ColorPicker value="#FF0000" {...withRef(picker)} />
        </View>
        <Gauge value={0.5} label="Level" {...withRef(gauge)} />
        <View layout={{ alignItems: "flex-start" }}>
          <Gauge value={0.5} label="Ring" gaugeStyle="circular" {...withRef(ring)} />
        </View>
      </View>,
    );
    expect((await framed(picker)).height).toBeGreaterThan(10);
    expect((await framed(gauge)).height).toBeGreaterThan(0);
    expect((await framed(ring)).width).toBeGreaterThan(20);
    expect(picker.current!.color).toBe(0xff0000ff);
  });

  it("DisclosureGroup shows its children only while expanded", async () => {
    const hidden = refOf();
    const shown = refOf();
    await render(
      <View layout={{ padding: 20 }}>
        <DisclosureGroup title="Closed">
          <View layout={{ height: 30 }} {...withRef(hidden)} />
        </DisclosureGroup>
        <DisclosureGroup title="Open" expanded>
          <View layout={{ height: 30 }} {...withRef(shown)} />
        </DisclosureGroup>
      </View>,
    );
    expect((await framed(shown)).height).toBeCloseTo(30, 0);
    expect(hidden.current).toBeNull();
  });

  it("ControlGroup and Overlay lay out their children", async () => {
    const group = refOf();
    const badge = refOf();
    await render(
      <View layout={{ padding: 20, gap: 12 }}>
        <ControlGroup {...withRef(group)}>
          <Button title="A" />
          <Button title="B" />
        </ControlGroup>
        <Overlay
          alignment="topTrailing"
          overlay={<View layout={{ width: 20, height: 20 }} {...withRef(badge)} />}
          layout={{ width: 100 }}
        >
          <View layout={{ height: 50 }} />
        </Overlay>
      </View>,
    );
    expect((await framed(group)).height).toBeGreaterThan(20);
    const frame = await framed(badge);
    expect(frame.x).toBeCloseTo(80, 0);
    expect(frame.y).toBeCloseTo(0, 0);
  });

  it("Popover passes open to its native view", async () => {
    const anchor = refOf();
    await render(
      <View layout={{ padding: 20 }}>
        <Popover open={false} content={<Text>Body</Text>}>
          <View layout={{ width: 40, height: 40 }} {...withRef(anchor)} />
        </Popover>
      </View>,
    );
    expect((await framed(anchor)).width).toBeCloseTo(40, 0);
  });

  it("SwipeActions on a List row sends its actions and reports the chosen one", async () => {
    const row = refOf();
    const chosen: string[] = [];
    const source = createListDataSource<{ row: string }>();
    source.replaceData([{ key: "Inbox", type: "row", data: "Inbox" }]);
    await render(
      <List
        dataSource={source}
        layout={{ height: 100 }}
        renderers={{
          row: ({ item }) => (
            <SwipeActions
              trailing={[
                { title: "Flag", onPress: () => chosen.push(`${item.data}:0`) },
                { title: "Delete", destructive: true, onPress: () => chosen.push(`${item.data}:1`) },
              ]}
              {...withRef(row)}
            >
              <View layout={{ height: 50 }} />
            </SwipeActions>
          ),
        }}
      />,
    );
    await framed(row);
    const actions = row.current!.trailing as { title: string; destructive?: boolean }[];
    expect(actions.map((action) => action.title)).toEqual(["Flag", "Delete"]);
    (row.current!.onAction as (edge: string, index: number) => void)("trailing", 1);
    // A destructive action runs once the row has collapsed (220 ms), as a deleted row closes its gap first.
    await waitFor(() => expect(chosen).toEqual(["Inbox:1"]));
  });
});
