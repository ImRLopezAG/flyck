const tasks = new Map<string, () => Promise<void>>();
let ready: Promise<void> | undefined;

/** Called by the database plugin before the app creates its root route. */
export function registerDatabaseStartup(id: string, task: () => Promise<void>): void {
  tasks.set(id, task);
  ready = undefined;
}

/** The root's beforeLoad awaits startup; failures reach its ordinary error component. */
export function databaseStartup(): Promise<void> | undefined {
  if (tasks.size === 0) return undefined;
  if (ready) return ready;
  const current = (async () => {
    for (const task of tasks.values()) await task();
  })();
  // A failed startup must be retryable (e.g. by the root error component), not cached forever.
  current.catch(() => {
    if (ready === current) ready = undefined;
  });
  return (ready = current);
}
