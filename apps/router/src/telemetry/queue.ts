import type { TelemetryAdapter, TelemetryEvent } from "./events";

/** The synchronous subset of nitro-mmkv used by telemetry. */
export interface TelemetryStorage {
  getString(key: string): string | undefined;
  set(key: string, value: string): void;
}

interface Queued {
  event: TelemetryEvent;
  destinations: string[];
}

/** Persist before sending; acknowledge destinations separately so one failed adapter loses no events. */
export class TelemetryQueue {
  private entries: Queued[];
  private running: Promise<void> | undefined;

  constructor(
    private storage: TelemetryStorage,
    private adapters: readonly TelemetryAdapter[],
    private allowed: () => boolean,
  ) {
    const saved = storage.getString("queue");
    this.entries = saved === undefined ? [] : JSON.parse(saved);
  }

  private save() {
    this.storage.set("queue", JSON.stringify(this.entries));
  }

  push(event: TelemetryEvent) {
    this.entries.push({ event, destinations: [...new Set(this.adapters.map((adapter) => adapter.name))] });
    this.save();
  }

  flush(): Promise<void> {
    if (this.running !== undefined) return this.running;
    if (!this.allowed()) return Promise.resolve();
    this.running = this.deliver().finally(() => {
      this.running = undefined;
    });
    return this.running;
  }

  private async deliver() {
    // Snapshot, so appends made while an adapter awaits are retained for the next batch.
    const batch = this.entries.slice();
    for (const adapter of this.adapters) {
      if (!this.allowed()) break;
      const pending = batch.filter((entry) => entry.destinations.includes(adapter.name));
      if (pending.length === 0) continue;
      try {
        await adapter.send(pending.map((entry) => entry.event));
      } catch {
        continue;
      }
      for (const entry of pending) entry.destinations = entry.destinations.filter((name) => name !== adapter.name);
      this.entries = this.entries.filter((entry) => entry.destinations.length > 0);
      this.save();
    }
  }
}
