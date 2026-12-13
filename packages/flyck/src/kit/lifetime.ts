import { endScope } from "./lifetimes";

/** Defined by the bundler: true in development, false in release builds. */
declare const __DEV__: boolean;

/** Counts only. No resource names, URLs, or credentials are retained for diagnostics. */
export class Lifetime {
  #resources = new Map<() => void, "timer" | "listener" | "work">();
  #disposed = false;

  get disposed() {
    return this.#disposed;
  }

  snapshot() {
    const counts = { timer: 0, listener: 0, work: 0 };
    for (const kind of this.#resources.values()) counts[kind]++;
    return counts;
  }

  #track(kind: "timer" | "listener" | "work", cleanup: () => void) {
    const release = () => {
      if (this.#resources.delete(release)) cleanup();
    };
    if (this.#disposed) cleanup();
    else this.#resources.set(release, kind);
    return release;
  }

  listen(subscribe: () => () => void) {
    if (this.#disposed) return () => {};
    return this.#track("listener", subscribe());
  }

  timeout(callback: () => void, ms: number) {
    if (this.#disposed) return () => {};
    const timer = setTimeout(() => {
      release();
      callback();
    }, ms);
    const release = this.#track("timer", () => clearTimeout(timer));
    return release;
  }

  /** Release manually when work finishes, or let disposal cancel it. */
  own(cancel: () => void) {
    return this.#track("work", cancel);
  }

  /** Returns outstanding counts at teardown, even when cleanup releases other resources. */
  dispose() {
    const outstanding = this.snapshot();
    this.#disposed = true;
    const errors: unknown[] = [];
    for (const release of this.#resources.keys()) {
      try {
        release();
      } catch (error) {
        errors.push(error);
      }
    }
    if (typeof __DEV__ !== "undefined" && __DEV__) endScope(this, outstanding, errors.length);
    if (errors.length) throw new AggregateError(errors, "Lifetime cleanup failed");
    return outstanding;
  }
}
