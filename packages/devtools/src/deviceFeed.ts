import type { AnyFlyck } from "flyck";
import type { AppMessage, DevtoolsCatalog, DevtoolsAppSnapshot } from "./protocol";

type Sample = { kind: string; durationMs?: number; actualMs?: number };
type RecordMessage = Extract<AppMessage, { type: "telemetry" | "instrumentation" }>;
export interface DeviceData {
  snapshot?: DevtoolsAppSnapshot;
  catalog: DevtoolsCatalog;
  history: Extract<AppMessage, { type: "event" }>["event"][];
  telemetry: RecordMessage[];
  samples: Sample[];
}
const empty = (): DeviceData => ({ snapshot: undefined, catalog: {}, history: [], telemetry: [], samples: [] });

// Reuse the client's existing observations, even when the browser is disconnected.
function createFeed() {
  let data = empty();
  const listeners = new Set<() => void>();
  function update(next: Partial<DeviceData>) {
    data = { ...data, ...next };
    for (const notify of listeners) notify();
  }
  return {
    read: () => data,
    subscribe: (notify: () => void) => {
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
      };
    },
    catalog: (catalog: DevtoolsCatalog) => update({ catalog }),
    publish(message: AppMessage | { type: "perf"; samples: Sample[] }) {
      switch (message.type) {
        case "snapshot":
          update({ snapshot: message.snapshot });
          break;
        case "event":
          update({ history: [message.event, ...data.history.slice(0, 199)] });
          break;
        case "telemetry":
        case "instrumentation":
          update({ telemetry: [message, ...data.telemetry.slice(0, 199)] });
          break;
        case "perf":
          update({ samples: [...data.samples, ...message.samples].slice(-500) });
          break;
      }
    },
    clear: () => update(empty()),
  };
}
let feeds: WeakMap<AnyFlyck, ReturnType<typeof createFeed>> | undefined;
export function deviceFeed(router: AnyFlyck) {
  feeds ??= new WeakMap();
  let feed = feeds.get(router);
  if (!feed) {
    feed = createFeed();
    feeds.set(router, feed);
  }
  return feed;
}
