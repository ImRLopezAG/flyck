import type { Mutation, QueryClient } from "@tanstack/query-core";
import type { MutationStorage } from "nitro-router/state";

/**
 * Keeps each account's outbox apart. Every queued message carries the account that wrote it, the
 * stored queue is split into one entry per account, and only the signed-in account's messages
 * are in Query's cache, so only they are shown and replayed. Signing out keeps that account's
 * messages stored until it signs in again; another account never sends or sees them.
 *
 * This file imports nothing native, so its rules are tested in Node.
 */

/** The slice of an MMKV instance the outbox uses. */
export interface StringStore {
  getString(key: string): string | undefined;
  set(key: string, value: string): void;
  remove(key: string): void;
}

/** What every queued message carries: the account that wrote it. */
export interface Owned {
  owner: string;
}

// The stored form nitro-router writes for each paused mutation.
interface Saved {
  mutationKey: readonly unknown[];
  scope?: { id: string };
  meta?: Record<string, unknown>;
  state: { status: string; variables: unknown; submittedAt: number } & Record<string, unknown>;
}

/** Where the account signed in at the last run is kept, so a cold start restores only its queue. */
export const ACCOUNT_KEY = "outbox.account";

export const ownerOf = (variables: unknown): string | undefined => {
  const owner = (variables as Partial<Owned> | null | undefined)?.owner;
  return typeof owner === "string" ? owner : undefined;
};

const partition = (key: string, owner: string) => `${key}@${encodeURIComponent(owner)}`;

export interface AccountOutbox {
  /** Hand this to `setMutationStorage`. */
  storage: MutationStorage;
  /** The account whose messages are shown and sent, or null while signed out. */
  account(): string | null;
  /**
   * Switches to `account` (null when signed out): other accounts' messages leave the cache and
   * stay stored, and this account's stored messages come back and replay.
   */
  setAccount(account: string | null): void;
}

export function createAccountOutbox(store: StringStore, queryClient: QueryClient): AccountOutbox {
  let current: string | null = store.getString(ACCOUNT_KEY) ?? null;
  // nitro-router writes the whole queue it holds at once, which covers every account whose
  // stored queue it read or that queued a message this run. Only those partitions are rewritten;
  // the others stay as stored.
  const loaded = new Set<string>();
  const keys = new Set<string>();

  const read = (key: string, owner: string): Saved[] => {
    try {
      const text = store.getString(partition(key, owner));
      return text ? (JSON.parse(text) as Saved[]) : [];
    } catch {
      return [];
    }
  };

  const storage: MutationStorage = {
    getItem: (key) => {
      keys.add(key);
      if (current === null) return undefined;
      loaded.add(current);
      return store.getString(partition(key, current));
    },
    setItem: (key, value) => {
      keys.add(key);
      const groups = new Map<string, Saved[]>();
      // An entry with no owner is never written: it could only ever be sent as whoever is signed in.
      for (const entry of JSON.parse(value) as Saved[]) {
        const owner = ownerOf(entry.state?.variables);
        if (owner === undefined) continue;
        loaded.add(owner);
        groups.set(owner, [...(groups.get(owner) ?? []), entry]);
      }
      for (const owner of loaded) {
        const entries = groups.get(owner);
        if (entries === undefined) store.remove(partition(key, owner));
        else store.set(partition(key, owner), JSON.stringify(entries));
      }
    },
    removeItem: (key) => {
      keys.add(key);
      for (const owner of loaded) store.remove(partition(key, owner));
    },
  };

  const cache = () => queryClient.getMutationCache();

  const restore = (owner: string) => {
    // Messages already in the cache are skipped; the rest join it and are stored again from there.
    const present = new Set(
      cache()
        .getAll()
        .map((mutation) => mutation.options.meta?.offlineMutationId),
    );
    for (const key of keys) {
      const saved = read(key, owner).sort((a, b) => a.state.submittedAt - b.state.submittedAt);
      for (const entry of saved) {
        if (present.has(entry.meta?.offlineMutationId)) continue;
        // nitro-router's cache hook files these into its offline queue and stores them again.
        cache().build(queryClient, { mutationKey: entry.mutationKey, scope: entry.scope, meta: entry.meta }, {
          ...entry.state,
          isPaused: entry.state.status !== "error",
          status: entry.state.status === "error" ? "error" : "pending",
        } as never);
      }
    }
  };

  const setAccount = (account: string | null) => {
    if (account === current) return;
    current = account;
    if (account === null) store.remove(ACCOUNT_KEY);
    else store.set(ACCOUNT_KEY, account);
    // oxlint-disable-next-line no-explicit-any -- every mutation in the cache, whatever its types
    const foreign = (mutation: Mutation<any, any, any, any>) => {
      const owner = ownerOf(mutation.state.variables);
      return owner !== undefined && owner !== account;
    };
    for (const mutation of cache().getAll().filter(foreign)) cache().remove(mutation);
    if (account !== null) {
      restore(account);
      void queryClient.resumePausedMutations().catch(() => {});
    }
  };

  return { storage, account: () => current, setAccount };
}
