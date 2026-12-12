// Per-type row bind timing from the List's `onBind`, in release builds too: the first bind of each
// type, the other binds that created a row's native views, and the binds that updated a recycled
// row. `renderMs` is the row component's own render, the JavaScript part of a bind; the rest is
// React's reconciliation and commit, which creates or updates the native views, and their layout.

import type { ListBindInfo } from "@flyck/ui";

type Samples = {
  first?: number;
  second?: number;
  firstRender?: number;
  created: number[];
  updated: number[];
  render: number[];
};

export class BindTiming {
  private types = new Map<string, Samples>();
  private pendingRender = new Map<string, number>();

  private samples(type: string) {
    let samples = this.types.get(type);
    if (samples === undefined) this.types.set(type, (samples = { created: [], updated: [], render: [] }));
    return samples;
  }

  /** The row component of `kind` rendered in `ms`; the bind it belongs to reports next. */
  rendered(kind: string, ms: number) {
    this.pendingRender.set(kind, ms);
  }

  bound(info: ListBindInfo) {
    // The data form names types `t:<getItemType>`.
    const type = info.type.startsWith("t:") ? info.type.slice(2) : info.type;
    const samples = this.samples(type);
    const render = this.pendingRender.get(type);
    this.pendingRender.delete(type);
    if (samples.first === undefined) {
      samples.first = info.durationMs;
      samples.firstRender = render;
      return;
    }
    samples.second ??= info.durationMs;
    if (render !== undefined) samples.render.push(render);
    (info.created ? samples.created : samples.updated).push(info.durationMs);
  }

  metrics(): Record<string, number> {
    const metrics: Record<string, number> = {};
    const round = (value: number) => Math.round(value * 100) / 100;
    const at = (values: number[], fraction: number) => {
      const sorted = [...values].sort((a, b) => a - b);
      return sorted[Math.min(sorted.length - 1, Math.floor(fraction * sorted.length))]!;
    };
    for (const [type, samples] of this.types) {
      if (samples.first !== undefined) metrics[`bind_${type}_firstMs`] = round(samples.first);
      // With prewarming, the first bind is the offscreen one at idle and this is the first on screen.
      if (samples.second !== undefined) metrics[`bind_${type}_secondMs`] = round(samples.second);
      if (samples.firstRender !== undefined) metrics[`bind_${type}_firstRenderMs`] = round(samples.firstRender);
      metrics[`bind_${type}_createdCount`] = samples.created.length;
      metrics[`bind_${type}_updatedCount`] = samples.updated.length;
      if (samples.created.length > 0) metrics[`bind_${type}_createdMedianMs`] = round(at(samples.created, 0.5));
      if (samples.updated.length > 0) {
        metrics[`bind_${type}_updatedMedianMs`] = round(at(samples.updated, 0.5));
        metrics[`bind_${type}_updatedP95Ms`] = round(at(samples.updated, 0.95));
      }
      if (samples.render.length > 0) metrics[`bind_${type}_renderMedianMs`] = round(at(samples.render, 0.5));
    }
    return metrics;
  }
}
