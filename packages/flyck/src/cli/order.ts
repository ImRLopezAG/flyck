/** Stable topological order; dependencies on packages not installed are optional. */
export function orderSteps<T extends { name: string; after?: readonly string[] }>(steps: readonly T[]): T[] {
  const byName = new Map<string, T>();
  for (const step of steps) {
    if (byName.has(step.name)) throw new Error(`Duplicate setup step: ${step.name}`);
    byName.set(step.name, step);
  }
  const done = new Set<string>();
  const visiting: string[] = [];
  const ordered: T[] = [];
  const visit = (step: T) => {
    if (done.has(step.name)) return;
    const cycle = visiting.indexOf(step.name);
    if (cycle !== -1) throw new Error(`Setup dependency cycle: ${[...visiting.slice(cycle), step.name].join(" -> ")}`);
    visiting.push(step.name);
    for (const name of step.after ?? []) {
      const dependency = byName.get(name);
      if (dependency !== undefined) visit(dependency);
    }
    visiting.pop();
    done.add(step.name);
    ordered.push(step);
  };
  for (const step of steps) visit(step);
  return ordered;
}
