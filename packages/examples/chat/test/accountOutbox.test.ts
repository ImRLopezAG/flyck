/// <reference types="bun" />
import { describe, expect, it } from "bun:test";
import { MutationObserver, onlineManager, QueryClient } from "@tanstack/query-core";
import { ACCOUNT_KEY, createAccountOutbox, ownerOf, type StringStore } from "../src/accountOutbox";

const KEY = "nitro-router.offline-mutations";

function memoryStore(initial: Record<string, string> = {}): StringStore & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getString: (key) => data.get(key),
    set: (key, value) => void data.set(key, value),
    remove: (key) => void data.delete(key),
  };
}

const saved = (owner: string, text: string, id: string, submittedAt = 1) => ({
  mutationKey: ["send-message"],
  scope: { id: "nitro-router/offline" },
  meta: { offlineMutationId: id },
  state: { status: "pending", variables: { owner, text }, submittedAt },
});

// Writes the queue the way nitro-router's offline connector does: everything it holds at once,
// keeping a message until it succeeds, even after it leaves Query's cache.
function persistLikeTheRouter(client: QueryClient, write: (value: string) => void) {
  const outstanding = new Map<unknown, unknown>();
  return client.getMutationCache().subscribe(() => {
    for (const mutation of client.getMutationCache().getAll()) {
      const id = mutation.options.meta?.offlineMutationId ?? mutation.mutationId;
      mutation.options.meta = { ...mutation.options.meta, offlineMutationId: id };
      if (mutation.state.status === "success") outstanding.delete(id);
      else if (mutation.state.status === "pending")
        outstanding.set(id, {
          mutationKey: mutation.options.mutationKey,
          scope: mutation.options.scope,
          meta: mutation.options.meta,
          state: mutation.state,
        });
    }
    write(JSON.stringify([...outstanding.values()]));
  });
}

function client(sent: string[], account: () => string | null) {
  const queryClient = new QueryClient();
  queryClient.setMutationDefaults(["send-message"], {
    mutationFn: async (variables: { owner: string; text: string }) => {
      sent.push(`${variables.text} from ${variables.owner} as ${account()}`);
    },
  });
  return queryClient;
}

describe("account outbox storage", () => {
  it("stores each account's queue apart and reads only the signed-in account's", () => {
    const store = memoryStore({ [ACCOUNT_KEY]: "grace" });
    const outbox = createAccountOutbox(store, new QueryClient());
    outbox.storage.getItem(KEY);
    outbox.storage.setItem(KEY, JSON.stringify([saved("ada", "hi", "1"), saved("grace", "yo", "2")]));
    const grace = JSON.parse(outbox.storage.getItem(KEY) ?? "[]");
    expect(grace.map((entry: { state: { variables: unknown } }) => ownerOf(entry.state.variables))).toEqual(["grace"]);
    outbox.setAccount(null);
    expect(outbox.storage.getItem(KEY)).toBeUndefined();
    expect(store.data.has(ACCOUNT_KEY)).toBe(false);
  });

  it("never stores a message without an owner", () => {
    const store = memoryStore({ [ACCOUNT_KEY]: "ada" });
    const outbox = createAccountOutbox(store, new QueryClient());
    outbox.storage.setItem(KEY, JSON.stringify([{ ...saved("ada", "x", "1"), state: { variables: { text: "x" } } }]));
    expect(outbox.storage.getItem(KEY)).toBeUndefined();
  });

  it("leaves the stored queue of an account that was not read this run alone", () => {
    const store = memoryStore({ [ACCOUNT_KEY]: "grace" });
    const first = createAccountOutbox(store, new QueryClient());
    first.setAccount("ada");
    first.storage.setItem(KEY, JSON.stringify([saved("ada", "hi", "1")]));
    // A new launch signed in as Grace writes Grace's queue; Ada's stays.
    store.set(ACCOUNT_KEY, "grace");
    const second = createAccountOutbox(store, new QueryClient());
    second.storage.getItem(KEY);
    second.storage.setItem(KEY, JSON.stringify([saved("grace", "yo", "2")]));
    second.storage.removeItem(KEY);
    second.setAccount("ada");
    expect(JSON.parse(second.storage.getItem(KEY) ?? "[]")).toHaveLength(1);
  });
});

describe("account outbox replay", () => {
  it("a message Ada queued is never sent or shown as Grace, and goes out when Ada is back", async () => {
    onlineManager.setOnline(false);
    try {
      const store = memoryStore({ [ACCOUNT_KEY]: "ada" });
      const sent: string[] = [];
      let outbox: ReturnType<typeof createAccountOutbox> | undefined;
      const queryClient = client(sent, () => outbox?.account() ?? null);
      outbox = createAccountOutbox(store, queryClient);
      outbox.storage.getItem(KEY);
      const stop = persistLikeTheRouter(queryClient, (value) => outbox.storage.setItem(KEY, value));

      void new MutationObserver<void, Error, { owner: string; text: string }>(queryClient, {
        mutationKey: ["send-message"],
      })
        .mutate({ owner: "ada", text: "from ada" })
        .catch(() => {});
      await Bun.sleep(0);
      expect(queryClient.getMutationCache().getAll()).toHaveLength(1);

      outbox.setAccount(null);
      outbox.setAccount("grace");
      onlineManager.setOnline(true);
      await queryClient.resumePausedMutations();
      await Bun.sleep(10);
      expect(sent).toEqual([]);
      expect(queryClient.getMutationCache().getAll()).toHaveLength(0);

      outbox.setAccount("ada");
      await Bun.sleep(10);
      expect(sent).toEqual(["from ada from ada as ada"]);
      stop();
    } finally {
      onlineManager.setOnline(true);
    }
  });
});
