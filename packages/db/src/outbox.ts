import type { MutationStorage } from "flyck/state";
import type { QueryClient } from "@tanstack/query-core";
import { NitroModules } from "nitro-core";
import type { MMKV } from "nitro-mmkv";
import { connectOfflineMutations, findOfflineMutation, OFFLINE_SCOPE } from "flyck/kit";
import { emitSyncSpan } from "./syncEvents";
import { randomId } from "flyck/kit";

/** Pass to setMutationStorage before constructing the router or an outbox. */
export function mmkvMutationStorage(id = "flyck.offline"): MutationStorage {
  const Constructor = NitroModules.getHybridClass("storage.MMKV") as typeof MMKV;
  const store = new Constructor({ id });
  return {
    getItem: (key) => store.getString(key),
    setItem: (key, value) => store.set(key, value),
    removeItem: (key) => {
      store.remove(key);
    },
  };
}

// Compare JSON objects independently of property order. Keep query-core an optional type-only peer.
function operationKey(key: readonly unknown[], value: unknown) {
  return JSON.stringify([key, value], (_, item) =>
    item !== null && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(
          Object.keys(item)
            .sort()
            .map((name) => [name, item[name]]),
        )
      : item,
  );
}

export interface OutboxContext {
  meta?: Record<string, unknown>;
}
type Handler<T> = (value: T, context: OutboxContext) => Promise<unknown>;

/**
 * Collection handlers enqueue JSON data and return after cache submission, without waiting
 * for connectivity. Register all handlers at startup, before the queue restores. The server
 * must atomically record context.meta.offlineMutationId with the effect and return the
 * original success on retries, including after a lost response. Reject changed requests
 * for the same key. Acknowledged keys are forgotten locally. This uses the router's paused-mutation
 * queue, storage and retry policy, including for online sends; it creates no parallel queue.
 */
export function createOutbox<THandlers extends Record<string, Handler<any>>>(options: {
  queryClient: QueryClient;
  handlers: THandlers;
  id?: string;
  /** HTTP 409/412. Keep failed writes by default. A resolver must finish reconciliation before acknowledging. */
  conflictPolicy?:
    | "retain"
    | "server-wins"
    | ((
        error: unknown,
        mutation: { name: string; value: unknown; context: OutboxContext },
      ) => Promise<"retain" | "resolved">);
  /** Called when a mutation fails for good (after Query's retries). Defaults to console.error. */
  onError?: (error: unknown, mutation: { name: string; value: unknown }) => void;
}) {
  const { queryClient, handlers, id = "api" } = options;
  const report = (error: unknown, name: string, value: unknown) => {
    try {
      if (options.onError) options.onError(error, { name, value });
      else console.error(`flyck: outbox mutation "${name}" failed`, error);
    } catch (callbackError) {
      console.error("flyck: outbox onError callback failed", callbackError);
    }
  };
  const key = (name: string) => ["flyck.outbox", id, name] as const;
  const measured = Object.fromEntries(
    Object.entries(handlers).map(([name, handler]) => [
      name,
      async (value: unknown, context: OutboxContext) => {
        const startTime = Date.now();
        let failed = false;
        try {
          return await handler(value, context);
        } catch (error) {
          const refusal = error as { status?: number; response?: { status?: number } } | null;
          const status = refusal?.status ?? refusal?.response?.status;
          if (status === 409 || status === 412) {
            const policy = options.conflictPolicy;
            if (policy === "server-wins") return;
            if (typeof policy === "function") {
              failed = true;
              if ((await policy(error, { name, value, context })) === "resolved") {
                failed = false;
                return;
              }
            }
          }
          failed = true;
          throw error;
        } finally {
          emitSyncSpan({
            traceId: randomId(16),
            spanId: randomId(8),
            name: "sync.outbox",
            startTime,
            endTime: Date.now(),
            attributes: {},
            status: { code: failed ? "ERROR" : "OK" },
          });
        }
      },
    ]),
  );
  for (const [name, handler] of Object.entries(measured))
    queryClient.setMutationDefaults(key(name), {
      mutationFn: handler,
      // Restored writes have no original enqueue promise. Query calls this once
      // after the final attempt for both live and restored writes.
      onError: (error, value) => report(error, name, value),
    });
  const stop = connectOfflineMutations(queryClient);
  let disposed = false;
  return {
    /** Reuse a storage-wide key only for retries of the same operation. Omit for independent writes. */
    async enqueue<TName extends keyof THandlers & string>(
      name: TName,
      value: Parameters<THandlers[TName]>[0],
      options?: { idempotencyKey?: string },
    ) {
      if (disposed) throw new Error("Outbox was disposed");
      if (!Object.hasOwn(handlers, name)) throw new Error(`Unknown outbox handler: ${name}`);
      // Reject unserializable payloads before Query can accept an optimistic local write.
      const encoded = JSON.stringify(value);
      if (encoded === undefined) throw new TypeError("Outbox values must be JSON data");
      const payload: unknown = JSON.parse(encoded);
      const offlineMutationId = options?.idempotencyKey;
      if (offlineMutationId !== undefined) {
        if (typeof offlineMutationId !== "string" || !offlineMutationId.trim()) {
          throw new TypeError("Outbox idempotencyKey must be a nonempty string");
        }
        const existing = findOfflineMutation(queryClient, offlineMutationId);
        if (existing) {
          if (operationKey(existing.mutationKey, existing.state.variables) !== operationKey(key(name), payload)) {
            throw new Error("Outbox idempotencyKey already belongs to a different operation");
          }
          if (existing.state.status === "error") throw new Error("Outbox operation previously failed");
          return;
        }
      }
      const mutation = queryClient.getMutationCache().build(queryClient, {
        mutationKey: key(name),
        ...(offlineMutationId === undefined ? {} : { meta: { offlineMutationId } }),
        scope: { id: OFFLINE_SCOPE },
        networkMode: "online",
        mutationFn: measured[name],
      });
      // execute dispatches pending synchronously; the existing cache subscriber persists it.
      void mutation.execute(payload).catch(() => {});
    },
    dispose() {
      if (!disposed) {
        disposed = true;
        stop();
      }
    },
  };
}
