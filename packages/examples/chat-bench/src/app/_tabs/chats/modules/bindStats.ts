// Debug-only timing of row binds: from a row's render to its layout effect, which both run inside
// the List's synchronous bind (React render, commit and native view updates). Tests read it to
// report bind cost; release builds record nothing.

const samples = new Map<string, number[]>();

export const bindStatsEnabled = () => __DEV__;

export function recordBind(type: string, milliseconds: number) {
  let list = samples.get(type);
  if (list === undefined) samples.set(type, (list = []));
  list.push(milliseconds);
}

export function resetBindStats() {
  samples.clear();
}

/** Count, median, 95th percentile and maximum per row type, in milliseconds. */
export function bindStats(): Record<string, { count: number; median: number; p95: number; max: number }> {
  const result: Record<string, { count: number; median: number; p95: number; max: number }> = {};
  for (const [type, list] of samples) {
    const sorted = [...list].sort((a, b) => a - b);
    const at = (fraction: number) => sorted[Math.min(sorted.length - 1, Math.floor(fraction * sorted.length))]!;
    result[type] = { count: sorted.length, median: at(0.5), p95: at(0.95), max: sorted.at(-1)! };
  }
  return result;
}
