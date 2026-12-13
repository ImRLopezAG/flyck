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

/** Oldest entries are dropped past either bound so an offline or failing adapter can't grow storage forever. */
export const MAX_QUEUED_EVENTS = 1000;
export const MAX_QUEUED_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function isQueued(value: unknown): value is Queued {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Partial<Queued>;
  return (
    typeof entry.event === "object" &&
    entry.event !== null &&
    Array.isArray(entry.destinations) &&
    entry.destinations.every((name) => typeof name === "string")
  );
}

/** Persist before sending; acknowledge destinations separately so one failed adapter loses no events. */
export class TelemetryQueue {
  private entries: Queued[];
  private running: Promise<void> | undefined;
  private generation = 0;
  private saveScheduled = false;

  constructor(
    private storage: TelemetryStorage,
    private adapters: readonly TelemetryAdapter[],
    private allowed: () => boolean,
  ) {
    const configured = new Set(adapters.map((adapter) => adapter.name));
    let parsed: unknown = [];
    const saved = storage.getString("queue");
    try {
      if (saved !== undefined) parsed = JSON.parse(saved);
    } catch {
      parsed = [];
    }
    // Corrupt storage must not crash router construction; unknown adapters would never acknowledge.
    this.entries = (Array.isArray(parsed) ? parsed.filter(isQueued) : [])
      .map((entry) => ({ ...entry, destinations: entry.destinations.filter((name) => configured.has(name)) }))
      .filter((entry) => entry.destinations.length > 0);
    this.trim();
    if (saved !== undefined) this.save();
  }

  private trim() {
    const cutoff = Date.now() - MAX_QUEUED_AGE_MS;
    this.entries = this.entries.filter(
      (entry) => typeof entry.event.timestamp !== "number" || entry.event.timestamp >= cutoff,
    );
    if (this.entries.length > MAX_QUEUED_EVENTS) this.entries = this.entries.slice(-MAX_QUEUED_EVENTS);
  }

  private save() {
    this.saveScheduled = false;
    this.storage.set("queue", JSON.stringify(this.entries));
  }

  /** Coalesces the writes of synchronous bursts of events into one serialisation. */
  private scheduleSave() {
    if (this.saveScheduled) return;
    this.saveScheduled = true;
    queueMicrotask(() => {
      if (this.saveScheduled) this.save();
    });
  }

  get size() {
    return this.entries.length;
  }

  push(event: TelemetryEvent) {
    this.entries.push({ event, destinations: [...new Set(this.adapters.map((adapter) => adapter.name))] });
    this.trim();
    this.scheduleSave();
  }

  /** Forgets every pending event, in memory and on disk (consent revocation). */
  clear() {
    // A subsequent grant cannot revive a batch already handed to an adapter.
    this.generation++;
    this.running = undefined;
    this.entries = [];
    this.save();
  }

  flush(): Promise<void> {
    if (this.running !== undefined) return this.running;
    if (!this.allowed()) return Promise.resolve();
    const generation = this.generation;
    const running = this.deliver(generation).finally(() => {
      if (this.running === running) this.running = undefined;
    });
    if (generation === this.generation) this.running = running;
    return running;
  }

  private async deliver(generation: number) {
    // Snapshot, so appends made while an adapter awaits are retained for the next batch.
    const batch = this.entries.slice();
    for (const adapter of this.adapters) {
      if (generation !== this.generation || !this.allowed()) break;
      const pending = batch.filter((entry) => entry.destinations.includes(adapter.name));
      if (pending.length === 0) continue;
      try {
        await adapter.send(pending.map((entry) => entry.event));
      } catch {
        continue;
      }
      // Consent may have been revoked (and the queue cleared) while the adapter awaited.
      if (generation !== this.generation || !this.allowed()) break;
      for (const entry of pending) entry.destinations = entry.destinations.filter((name) => name !== adapter.name);
      this.entries = this.entries.filter((entry) => entry.destinations.length > 0);
      this.save();
    }
  }
}
