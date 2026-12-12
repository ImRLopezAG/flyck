import "@flyck/devtools/register";
import "@flyck/telemetry/register";
// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import { describe, expect, it } from "nitro-ui-harness";
import { Text } from "nitro-ui-renderer";
import { createRootRoute, createRoute } from "flyck";
import { createTelemetry, type TelemetryEvent } from "@flyck/telemetry";
import { renderRouter } from "@flyck/testing";
import { MMKV } from "nitro-mmkv";

// This explicitly verifies native persistence, consent and route identity without a vendor SDK.
describe("telemetry native queue", () => {
  it("holds an offline queue across a client restart and sends after consent and reconnect", async () => {
    const store = new MMKV({ id: "flyck.telemetry.harness" });
    store.clearAll();
    const events: TelemetryEvent[] = [];
    const options = {
      adapters: [
        {
          name: "harness",
          send(batch: TelemetryEvent[]) {
            events.push(...batch);
          },
        },
      ],
      consent: false,
    };
    const first = createTelemetry(options, store);
    first.setOnline(false);
    // Events tracked without consent are dropped, so consent comes first; the queue is held offline.
    first.setConsent(true);
    first.setRoute("/notes/$id");
    first.track("offline");
    await first.flush();
    expect(events.length).toBe(0);
    const restarted = createTelemetry(options, store);
    restarted.setOnline(false);
    restarted.setOnline(true);
    await restarted.flush();
    expect(events[0]?.routeId).toBe("/notes/$id");
    store.clearAll();
  });

  it("emits a leaf view on focus and its time on screen on blur, using the pattern rather than the note id", async () => {
    new MMKV({ id: "flyck.telemetry" }).clearAll();
    const events: TelemetryEvent[] = [];
    const root = createRootRoute({
      telemetry: {
        consent: true,
        adapters: [
          {
            name: "harness",
            send(batch) {
              events.push(...batch);
            },
          },
        ],
      },
    });
    const note = createRoute({ getParentRoute: () => root, path: "notes/$id", component: () => <Text>Note</Text> });
    const other = createRoute({ getParentRoute: () => root, path: "other", component: () => <Text>Other</Text> });
    const app = await renderRouter({ routeTree: root.addChildren([note, other]), initialUrl: "/notes/42" });
    await app.router.navigate({ to: "/other" } as never);
    await app.settle();
    app.setAppState("background");
    await app.settle();
    const views = events.filter((event) => event.type === "screen_view").map((event) => event.routeId);
    expect(views[0]).toBe("/notes/$id");
    const leave = events.find((event) => event.name === "screen_leave");
    expect(leave?.routeId).toBe("/notes/$id");
    expect(typeof leave?.properties?.durationMs).toBe("number");
  });
});
