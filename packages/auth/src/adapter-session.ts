import type { AuthAdapter, AuthSession } from "./createAuth";
import { authRequest, secureStore } from "./native";
import {
  createCredentialVault,
  type AdapterCredentials,
  type CredentialProtection,
  type CredentialVault,
} from "./vault";

export interface StoredSession<User> {
  session: AuthSession<User>;
  accessToken: string;
  refreshToken?: string;
  idToken?: string;
  nonce?: string;
}

/**
 * The shared adapter core. Credentials live in a `CredentialVault`, which the biometric lock can
 * put behind Face ID, Touch ID or BiometricPrompt: then the tokens are only read after an
 * unlock, and `getToken` and refreshes wait for it. Mutations are serialized so a refresh
 * cannot restore credentials after logout.
 */
export function sessionAdapter<User, SignIn = void>(options: {
  storageKey: string;
  /** The adapter's own vault, when it keeps more credentials in it than the session, such as cookies. */
  vault?: CredentialVault;
  login: (input: SignIn) => Promise<StoredSession<User> | null>;
  refresh: (stored: StoredSession<User>) => Promise<StoredSession<User> | null>;
  logout: (stored: StoredSession<User> | null, cookie?: string) => Promise<void>;
  cookies?: {
    withLogin: <T>(
      run: () => Promise<T | null>,
      save: (data: T) => Promise<void>,
      discard: (retry: boolean) => Promise<void>,
    ) => Promise<T | null>;
    take: () => Promise<string>;
    wiping: (wipe: () => Promise<void>) => Promise<void>;
  };
}): AuthAdapter<User, SignIn> {
  const key = options.storageKey;
  // Behind biometrics, the user and expiry stay readable without a prompt, so the app knows a
  // session exists before the unlock; the tokens do not.
  const summaryKey = `${key}.session`;
  const vault = options.vault ?? createCredentialVault(`${key}.protected`, [key]);
  let protection: CredentialProtection = null;
  const listeners = new Set<(session: AuthSession<User> | null) => void>();
  let queue: Promise<unknown> = Promise.resolve();
  let refreshing: Promise<string | null> | undefined;
  /** Changes of the summary run one at a time, so a slow write cannot land after a sign-out's delete. */
  let summaries: Promise<unknown> = Promise.resolve();
  const changeSummary = (fn: () => Promise<void>): Promise<void> => {
    const next = summaries.then(fn);
    summaries = next.catch(() => {});
    return next;
  };
  const deleteSummary = () => changeSummary(() => secureStore.delete(summaryKey));
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const next = queue.then(fn, fn);
    queue = next.catch(() => {});
    return next;
  };
  const parse = (raw: string | undefined): StoredSession<User> | null | undefined => {
    if (raw === undefined) return undefined;
    try {
      const data = JSON.parse(raw) as StoredSession<User>;
      if (!data.session?.user) throw new Error();
      return data;
    } catch {
      return null;
    }
  };
  const read = async (): Promise<StoredSession<User> | null> => {
    const data = parse(await vault.get(key));
    if (data === undefined) return null;
    if (data === null || typeof data.accessToken !== "string") {
      await vault.delete(key);
      await deleteSummary();
      return null;
    }
    return data;
  };
  /** The session without its tokens, readable while the credentials are locked. */
  const summary = async (): Promise<AuthSession<User> | null> => {
    const stored = parse(await secureStore.get(summaryKey));
    if (stored) return stored.session;
    // Credentials stored before the lock was turned on are still unprotected; the unlock moves them.
    return parse(await secureStore.get(key))?.session ?? null;
  };
  const writeSummary = async (session: AuthSession<User> | null) => {
    if (session !== null && protection !== null) {
      await secureStore.set(summaryKey, JSON.stringify({ session }));
    } else await secureStore.delete(summaryKey);
  };
  // A partially replaced login is never readable. A later mutation retries
  // any failed deletion before another login can access the vault.
  let cleanupPending = false;
  const discard = async (retry = false) => {
    cleanupPending = true;
    for (const listener of listeners) listener(null);
    try {
      try {
        await vault.delete(key);
      } finally {
        await deleteSummary();
      }
      cleanupPending = retry;
    } finally {
      if (cleanupPending) vault.lock();
    }
  };
  const save = async (data: StoredSession<User> | null, onStored?: () => void) => {
    if (data) {
      await vault.set(key, JSON.stringify(data), onStored);
      await changeSummary(() => writeSummary(data.session));
    } else {
      await vault.delete(key);
      for (const listener of listeners) listener(null);
      await deleteSummary();
      cleanupPending = false;
      return;
    }
    for (const listener of listeners) listener(data?.session ?? null);
  };
  const current = async () => {
    let stored = await read();
    if (stored && (stored.session.expiresAt ?? 0) <= Date.now() + 30_000) {
      stored = await options.refresh(stored);
      await save(stored);
    }
    return stored;
  };
  const wipe = () => (options.cookies ? options.cookies.wiping(() => vault.wipe()) : vault.wipe());
  let pendingLogins = 0;
  const signOut = (previous?: Promise<void>, queuedLogin = false) =>
    vault.signingOut(async () => {
      const locked = vault.locked();
      // A preceding login can install cookies even if its session lookup later fails.
      const revoke = !locked || queuedLogin || pendingLogins > 0;
      if (locked) vault.lock();
      const early = locked ? wipe() : undefined;
      const finish = () => {
        refreshing = undefined;
        return serial(async () => {
          await early;
          await vault.hold(async () => {
            const cookie = revoke ? await options.cookies?.take() : undefined;
            const stored = await read();
            await save(null);
            if (!revoke) return;
            try {
              await options.logout(stored, cookie);
            } catch {
              if (process.env.NODE_ENV !== "production") console.warn("flyck: the provider's sign-out failed.");
            }
          });
        });
      };
      if (previous) {
        await early;
        await previous;
        await finish();
      } else {
        // Reserve the direct caller's place now, even if an earlier read is waiting for the wipe.
        await Promise.all([early, finish()]);
      }
    });
  const credentials: AdapterCredentials = {
    signOutAfter: signOut,
    disableIfEmpty() {
      if (!vault.disableIfEmpty?.()) return false;
      protection = null;
      return true;
    },
    configure(next) {
      protection = next;
      vault.configure(next);
    },
    async protect(next) {
      await vault.protect(next);
      protection = next;
      // Read in turn with the write: a session that ended meanwhile is not described again.
      await changeSummary(async () => {
        const stored = parse(await vault.get(key));
        await writeSummary(stored ? stored.session : null);
      });
    },
    // The protected item must belong to the session the app shows; a stale one left by another
    // user is never used. The vault asks before it opens, so no sign-out or sign-in runs between.
    unlock: (prompt) =>
      vault.unlock(prompt, {
        async missing() {
          // A summary can outlive a failed cleanup. Only plain credentials can justify migration.
          return !!(await secureStore.get(summaryKey)) && !parse(await secureStore.get(key))?.accessToken;
        },
        async matches(values) {
          const expected = await summary();
          const stored = parse(values.get(key));
          return (
            !expected ||
            (!!stored &&
              typeof stored.accessToken === "string" &&
              JSON.stringify(stored.session.user) === JSON.stringify(expected.user))
          );
        },
        // Not queued with the other changes: one of them may be waiting for this unlock.
        forget: () => secureStore.delete(summaryKey),
      }),
    lock: () => vault.lock(),
    locked: () => vault.locked(),
    async wipe() {
      await wipe();
      await deleteSummary();
    },
  };
  return {
    getSession: () =>
      serial(async () => {
        if (cleanupPending) return null;
        if (vault.locked()) return summary();
        return vault.hold(async () => {
          const stored = await read();
          if (stored === null || (stored.session.expiresAt ?? 0) > Date.now() + 30_000) return stored?.session ?? null;
          try {
            const next = await options.refresh(stored);
            await save(next);
            return next?.session ?? null;
          } catch {
            // Offline at launch: the stored session stays, and getToken refreshes it later. Only a
            // refresh that reports the session gone (null) ends it.
            return stored.session;
          }
        });
      }),
    signIn(input) {
      refreshing = undefined;
      pendingLogins++;
      return serial(async () => {
        if (cleanupPending) {
          await wipe();
          await deleteSummary();
          cleanupPending = false;
        }
        return vault.hold(async () => {
          const login = () => options.login(input);
          if (options.cookies) {
            const data = await options.cookies.withLogin(login, save, discard);
            return data?.session ?? null;
          }
          const data = await login();
          if (!data) return null;
          let replaced = false;
          try {
            await save(data, () => {
              replaced = true;
            });
          } catch (error) {
            if (replaced) await discard();
            throw error;
          }
          return data.session;
        });
      }).finally(() => {
        pendingLogins--;
      });
    },
    signOut: () => signOut(),
    getToken() {
      if (refreshing) return refreshing;
      const read = serial(() =>
        cleanupPending ? Promise.resolve(null) : vault.hold(async () => (await current())?.accessToken ?? null),
      ).finally(() => {
        if (refreshing === read) refreshing = undefined;
      });
      refreshing = read;
      return read;
    },
    onChange(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    credentials,
  };
}

export function endpoint(value: string, allowInsecureLocalhost = false): string {
  const url = new URL(value);
  if (
    url.username ||
    url.password ||
    url.hash ||
    (url.protocol !== "https:" &&
      !(
        allowInsecureLocalhost &&
        url.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
      ))
  ) {
    throw new Error("Auth requires HTTPS endpoints (HTTP loopback is opt-in for development).");
  }
  return url.toString();
}

export interface AuthResponse {
  ok: boolean;
  status: number;
  statusText: string;
  headers: Headers;
  url: string;
  text: () => Promise<string>;
  json: () => Promise<any>;
  clone: () => AuthResponse;
}
export async function authFetch(
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
): Promise<AuthResponse> {
  try {
    const data = JSON.parse(
      // Fetch clients pass a null body for GET; the native request takes a string or nothing.
      await authRequest(url, init?.method ?? "GET", JSON.stringify(init?.headers ?? {}), init?.body ?? undefined),
    );
    const response: AuthResponse = {
      ok: data.status >= 200 && data.status < 300,
      status: data.status,
      statusText: "",
      url,
      headers: new Headers(data.headers),
      text: async () => data.body,
      json: async () => JSON.parse(data.body),
      clone: () => response,
    };
    return response;
  } catch (cause) {
    throw new Error("Auth request failed.", { cause });
  }
}
export async function jsonResponse(response: AuthResponse): Promise<any> {
  if (!response.ok) throw new Error("Auth provider rejected the request.");
  try {
    return await response.json();
  } catch {
    throw new Error("Auth provider returned an invalid response.");
  }
}
