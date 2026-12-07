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
import { createTelemetry, type TelemetryEvent } from "../../../../packages/flyck/dist/telemetry/index.js";
import { renderRouter } from "flyck/testing";
import { MMKV } from "nitro-mmkv";

// Import the built entry directly: the lab root declares no telemetry, so the bundler plugin turns
// `flyck/telemetry` into a no-op, and the source entry would register its instrumentation
// in a separate copy of the router modules that `renderRouter` (built `flyck`) never sees.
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
    first.setRoute("/notes/$id");
    first.track("offline");
    first.setConsent(true);
    await first.flush();
    expect(events.length).toBe(0);
    const restarted = createTelemetry(options, store);
    restarted.setOnline(false);
    restarted.setOnline(true);
    await restarted.flush();
    expect(events[0]?.routeId).toBe("/notes/$id");
    store.clearAll();
  });

  it("emits a leaf view on blur using the pattern rather than the actual note id", async () => {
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
    const view = events.find((event) => event.type === "screen_view");
    expect(view?.routeId).toBe("/notes/$id");
    expect(typeof view?.properties?.durationMs).toBe("number");
  });
});
