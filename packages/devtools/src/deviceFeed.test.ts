import { expect, it } from "vite-plus/test";
import { deviceFeed } from "./deviceFeed";
import { toolRows } from "./toolRows";

it("keeps records scoped to the router and clears them on disconnect", () => {
  const feed = deviceFeed({} as never);
  for (let i = 0; i < 205; i++)
    feed.publish({
      type: "telemetry",
      windowId: "main",
      event: { type: "screen_view", timestamp: 1000, id: String(i), name: "view " + i },
    });
  expect(feed.read().telemetry).toHaveLength(200);
  expect(toolRows("Telemetry", feed.read())[0]?.title).toBe("view 204");
  expect(deviceFeed({} as never).read().telemetry).toHaveLength(0);
  feed.clear();
  expect(feed.read().telemetry).toHaveLength(0);
});
it("renders the public catalog, audit and resolved styles without exposing auth secrets", () => {
  const feed = deviceFeed({} as never);
  const auth = { status: "signedIn" as const, userId: "ada", token: "private-token" };
  feed.catalog({ env: [{ name: "PUBLIC_ENV", value: "staging", source: ".env" }] });
  feed.publish({
    type: "snapshot",
    snapshot: {
      windowId: "main",
      auth,
      layout: { kind: "stack", outlet: "main" },
      focused: "main",
      outlets: {},
      expected: {},
      actual: undefined,
      a11y: [{ id: "send", kind: "Send", issue: "missing-label" }],
      styles: [{ id: "card", component: "Card", className: "p-2", style: { background: "#123456" } }],
    },
  });
  const data = feed.read();
  expect(JSON.stringify(toolRows("Session", data))).not.toContain("private-token");
  expect(toolRows("Session", data)[1]?.detail).toBe("ada");
  expect(toolRows("Accessibility", data)[0]?.title).toBe("Send");
  expect(toolRows("Styles", data)[0]?.detail).toContain("#123456");
  expect(toolRows("Env", data)[0]?.detail).toContain("staging");
});

it("plots samples in arrival order while computing percentiles over valid measurements", () => {
  const feed = deviceFeed({} as never);
  feed.publish({ type: "perf", samples: [42, 0, 5, -1, NaN].map((actualMs) => ({ kind: "render", actualMs })) });
  const row = toolRows("Performance", feed.read())[0]!;
  expect(row.timing).toEqual({ count: 3, median: 5, p95: 42, max: 42, recent: [42, 0, 5] });
});
