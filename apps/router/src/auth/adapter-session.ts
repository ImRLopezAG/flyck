import type { AuthAdapter, AuthSession } from "./createAuth";
import { authRequest, secureStore } from "./native";

export interface StoredSession<User> {
  session: AuthSession<User>;
  accessToken: string;
  refreshToken?: string;
  idToken?: string;
  nonce?: string;
}

/** Serializes mutations so a refresh cannot restore credentials after logout. */
export function sessionAdapter<User, SignIn = void>(options: {
  storageKey: string;
  login: (input: SignIn) => Promise<StoredSession<User> | null>;
  refresh: (stored: StoredSession<User>) => Promise<StoredSession<User> | null>;
  logout: (stored: StoredSession<User> | null) => Promise<void>;
}): AuthAdapter<User, SignIn> {
  const listeners = new Set<(session: AuthSession<User> | null) => void>();
  let queue: Promise<unknown> = Promise.resolve();
  let refreshing: Promise<string | null> | undefined;
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const next = queue.then(fn, fn);
    queue = next.catch(() => {});
    return next;
  };
  const read = async (): Promise<StoredSession<User> | null> => {
    const raw = await secureStore.get(options.storageKey);
    if (raw === undefined) return null;
    try {
      const data = JSON.parse(raw) as StoredSession<User>;
      if (!data.session?.user || typeof data.accessToken !== "string") throw new Error();
      return data;
    } catch {
      await secureStore.delete(options.storageKey);
      return null;
    }
  };
  const save = async (data: StoredSession<User> | null) => {
    if (data) await secureStore.set(options.storageKey, JSON.stringify(data));
    else await secureStore.delete(options.storageKey);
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
  return {
    getSession: () => serial(async () => (await current())?.session ?? null),
    signIn: (input) =>
      serial(async () => {
        const data = await options.login(input);
        if (data) await save(data);
        return data?.session ?? null;
      }),
    signOut: () =>
      serial(async () => {
        const stored = await read();
        await save(null);
        await options.logout(stored);
      }),
    getToken() {
      refreshing ??= serial(async () => (await current())?.accessToken ?? null).finally(() => {
        refreshing = undefined;
      });
      return refreshing;
    },
    onChange(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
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
      await authRequest(url, init?.method ?? "GET", JSON.stringify(init?.headers ?? {}), init?.body),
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
  } catch {
    throw new Error("Auth request failed.");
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
