/** Loader calls per data-lab target, shown on screen so preloads and cache hits are visible. */
export const loads: Record<string, number> = {};

export async function slowLoad(name: string, ms: number, fail = false) {
  loads[name] = (loads[name] ?? 0) + 1;
  await new Promise<void>((resolve) => setTimeout(resolve, ms));
  if (fail) throw new Error(`${name} failed to load`);
  return { name, loadedAt: new Date().toISOString().slice(11, 23), count: loads[name] };
}
