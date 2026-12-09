import "@flyck/devtools/register";
// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import { describe, expect, it, render, waitFor } from "nitro-ui-harness";
import { createListDataSource, List, View } from "nitro-ui-renderer";
import { HostingProbe, type HostingTimings } from "flyck/internal";
import { Platform } from "nitro-ui-core";

// Hosting cost spike for native UI components: a SwiftUI (iOS) or Compose (Android) button
// against a UIKit or Material View one, sized by Yoga inside Nitro's layout. The timings are
// printed for the toolkit choice; the assertions cover the layout contract.

type Probe = {
  getFrame(): { x: number; y: number; width: number; height: number };
  readTimings(): HostingTimings;
  resetTimings(): void;
};
const now = () => performance.now();

async function frameOf(ref: { current: Probe | null }) {
  let frame = { x: 0, y: 0, width: 0, height: 0 };
  await waitFor(
    () => {
      frame = ref.current!.getFrame();
      expect(frame.width).toBeGreaterThan(0);
    },
    { timeout: 5000 },
  );
  return frame;
}

const toolkits = Platform.OS === "ios" ? (["hosted", "classic"] as const) : (["classic"] as const);

describe("hosted native controls", () => {
  for (const toolkit of toolkits) {
    it(`a ${toolkit} control inside a View row takes its intrinsic size from Yoga`, async () => {
      const short = { current: null as Probe | null };
      const long = { current: null as Probe | null };
      const row = { current: null as { getFrame(): { width: number } } | null };
      await render(
        <View ref={row as never} layout={{ flexDirection: "row", alignItems: "flex-start", padding: 20 }}>
          <HostingProbe ref={short as never} toolkit={toolkit} title="Go" />
          <HostingProbe ref={long as never} toolkit={toolkit} title="A much longer button title" />
        </View>,
      );
      const shortFrame = await frameOf(short);
      const longFrame = await frameOf(long);
      const rowFrame = row.current!.getFrame();
      console.log(`[ui-hosting] ${Platform.OS} ${toolkit} sizes`, JSON.stringify({ shortFrame, longFrame, rowFrame }));
      expect(shortFrame.height).toBeGreaterThan(20);
      expect(longFrame.width).toBeGreaterThan(shortFrame.width);
      expect(longFrame.x).toBe(shortFrame.x + shortFrame.width);
      expect(shortFrame.width + longFrame.width).toBeLessThan(rowFrame.width - 40);
    });
  }
});

/** Renders `element` and returns the wall time until the last probe has a frame, plus native totals. */
async function measure(element: (last: { current: Probe | null }) => React.ReactNode) {
  const last = { current: null as Probe | null };
  const start = now();
  await render(element(last));
  await frameOf(last);
  const wallMs = now() - start;
  const timings: HostingTimings = last.current!.readTimings();
  last.current!.resetTimings();
  return { wallMs, ...timings };
}

describe("hosting cost", () => {
  it("prints creation and layout timings per toolkit", async () => {
    const results: Record<string, unknown> = {};
    const titles = Array.from({ length: 100 }, (_, index) => `Row ${index}`);
    // A throwaway render first, so the first toolkit measured does not pay for warm-up alone.
    await measure((last) => <HostingProbe ref={last as never} toolkit="classic" title="warm" />);
    for (const toolkit of toolkits) {
      await measure((last) => <HostingProbe ref={last as never} toolkit={toolkit} title="warm" />);
      const standalone = [];
      for (let run = 0; run < 10; run++) {
        await render(<View />);
        standalone.push(
          await measure((last) => <HostingProbe ref={last as never} toolkit={toolkit} title={`One ${run}`} />),
        );
      }
      await render(<View />);
      const stack = await measure((last) => (
        <View>
          {titles.map((title, index) => (
            <HostingProbe
              key={title}
              ref={(index === 99 ? last : undefined) as never}
              toolkit={toolkit}
              title={title}
            />
          ))}
        </View>
      ));
      await render(<View />);
      const source = createListDataSource<{ row: string }>();
      source.replaceData(titles.map((title) => ({ type: "row" as const, key: title, data: title })));
      const list = await measure((last) => (
        <List
          layout={{ flex: 1 }}
          dataSource={source}
          renderers={{
            row: ({ item, getIndex }) => (
              <View layout={{ flexDirection: "row", padding: 4 }}>
                <HostingProbe
                  ref={(getIndex() === 0 ? last : undefined) as never}
                  toolkit={toolkit}
                  title={item.data}
                />
              </View>
            ),
          }}
        />
      ));
      const median = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
      results[toolkit] = {
        standalone: {
          wallMs: median(standalone.map((run) => run.wallMs)),
          creationMs: median(standalone.map((run) => run.creationMs)),
          measureMs: median(standalone.map((run) => run.measureMs)),
        },
        stack100: stack,
        list100: list,
      };
    }
    await render(<View />);
    console.log(`[ui-hosting] ${Platform.OS} timings`, JSON.stringify(results));
    expect(Object.keys(results).length).toBe(toolkits.length);
  });
});
