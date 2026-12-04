/** Serializes transactions across Drizzle and persistence drivers sharing a connection. */
const queues = new WeakMap<object, Promise<unknown>>();
export function withDatabaseLock<T>(db: object, operation: () => Promise<T>): Promise<T> {
  const previous = queues.get(db) ?? Promise.resolve();
  const result = previous.catch(() => {}).then(operation);
  queues.set(
    db,
    result.catch(() => {}),
  );
  return result;
}
