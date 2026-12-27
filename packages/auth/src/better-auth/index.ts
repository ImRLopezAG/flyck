import { createAuthClient, type BetterAuthClientPlugin, type ClientStore } from "better-auth/client";
import { parseSetCookieHeader } from "better-auth/cookies/utils";
import { authFetch, endpoint, sessionAdapter, type StoredSession } from "../adapter-session";
import { openAuthSession, pkce, secureStore } from "../native";
import { createCredentialVault, type CredentialVault } from "../vault";

export interface BetterAuthOptions {
  /** The full Better Auth base URL, normally https://example.com/api/auth. */
  baseURL: string;
  callbackURL: string;
  storageKey?: string;
  cookiePrefix?: string;
  allowInsecureLocalhost?: boolean;
}
interface Cookie {
  value: string;
  expires?: number;
}

/** Use with better-auth/client. The server needs @better-auth/expo's authorization proxy. */
export interface NativeClientPlugin {
  id: "flyck-native";
  getActions: (
    _fetch: unknown,
    store: ClientStore,
  ) => { getCookie: () => Promise<string>; clearNativeSession: () => Promise<void> };
  fetchPlugins: NonNullable<BetterAuthClientPlugin["fetchPlugins"]>;
}
/**
 * Without biometric protection this client shares the adapter's stored cookie and session.
 * With the lock on, the adapter's session is protected. This client's plain cookie
 * is removed whenever the vault cleans up, so it cannot keep a durable session of its own.
 */
export function nativeClient(options: BetterAuthOptions): NativeClientPlugin {
  return createNativeClient(options).plugin;
}

const cookieKey = (options: BetterAuthOptions, base: string) =>
  `${options.storageKey ?? `flyck.better-auth:${base}`}:cookies`;

interface SentCookies {
  generation: number;
  values: Map<string, string>;
  jar: JarState;
  token?: string;
}

interface JarState {
  /** Bumped as a clear begins and as its delete ends: a session cookie read before is an ended session's. */
  generation: number;
  /** Reads, merges and deletes of the jar run one at a time. */
  queue: Promise<unknown>;
}

/** By storage key, shared by every client of a jar: an app's own client and the adapter can use the same one. */
const jars = new Map<string, JarState>();
function jarState(key: string): JarState {
  let state = jars.get(key);
  if (state === undefined) jars.set(key, (state = { generation: 0, queue: Promise.resolve() }));
  return state;
}

const isToken = (name: string) => /[.-]session_token$/.test(name);
const isData = (name: string) => /[.-]session_data(?:\.\d+)?$/.test(name);
function parseCookies(raw: string | undefined): Record<string, Cookie> {
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}
function cookieJars(key: string) {
  const plain = jarState(JSON.stringify([key, false]));
  const protectedJar = jarState(JSON.stringify([key, true]));
  const wiping = async (remove: () => Promise<void>, jar: JarState) => {
    jar.generation++;
    try {
      await remove();
    } finally {
      jar.generation++;
    }
  };
  // A vault cleanup already owns the vault mutex. Never wait for a jar
  // operation which may itself be waiting for that mutex.
  const clearPlain = () => {
    const deleting = wiping(() => secureStore.delete(key), plain);
    plain.queue = Promise.allSettled([plain.queue, deleting]);
    return deleting;
  };
  const move = (run: () => Promise<void>) => {
    const next = Promise.all([plain.queue, protectedJar.queue]).then(run);
    plain.queue = protectedJar.queue = next.catch(() => {});
    return next;
  };
  return { plain, protectedJar, wiping, move, clearPlain };
}
function createNativeClient(options: BetterAuthOptions, vault?: CredentialVault) {
  const base = endpoint(options.baseURL, options.allowInsecureLocalhost).replace(/\/$/, "");
  const key = cookieKey(options, base);
  const prefix = options.cookiePrefix ?? "better-auth";
  const store = vault ?? secureStore;
  const jars = cookieJars(key);
  const currentJar = () => (vault?.protected() ? jars.protectedJar : jars.plain);
  const serially = <T>(fn: (jar: JarState) => Promise<T>): Promise<T> => {
    const jar = currentJar();
    const next = jar.queue.then(async () => (jar === currentJar() ? { value: await fn(jar) } : undefined));
    jar.queue = next.then(
      () => {},
      () => {},
    );
    return next.then((result) => (result ? result.value : serially(fn)));
  };
  let notify: (() => void) | undefined;
  const read = async () => parseCookies(await store.get(key));
  const sentWith = new WeakMap<object, SentCookies>();
  const wiping = (remove: () => Promise<void>, jar = currentJar()) => jars.wiping(remove, jar);
  const remove = (jar: JarState) => wiping(() => store.delete(key), jar);
  const clear = () => serially(remove);
  const describe = (cookies: Record<string, Cookie>, jar: JarState) => {
    const values = new Map(
      Object.entries(cookies)
        .filter(([, c]) => c.expires === undefined || c.expires > Date.now())
        .map(([name, c]) => [name, c.value]),
    );
    const token = Array.from(values).find(([name]) => isToken(name))?.[1];
    const stored = Array.from(values, ([name, value]) => name + "=" + value).join("; ");
    return { stored, sent: { generation: jar.generation, values, token, jar } };
  };
  const snapshot = async (jar: JarState) => describe(await read(), jar);
  const take = (expected?: string, headers?: Headers) =>
    serially(async (jar) => {
      const { stored, sent } = await snapshot(jar);
      if (expected !== undefined && sent.token !== expected) return "";
      if (stored) headers?.set("cookie", stored);
      await remove(jar);
      return stored;
    });
  // The adapter serializes logins. Keep ownership through session verification
  // and persistence, including rotations from the verification response.
  let login: { initial?: string; verifying: boolean; installed?: { token: string; cookie: string } } | undefined;
  async function withLogin<T>(
    run: () => Promise<T | null>,
    save: (data: T) => Promise<void>,
    revoke: (cookie: string) => Promise<void>,
    discard: (retry: boolean) => Promise<void>,
  ) {
    const attempt: NonNullable<typeof login> = { initial: (await serially(snapshot)).sent.token, verifying: false };
    login = attempt;
    let saved = false;
    try {
      const result = await run();
      if (result !== null) {
        await serially(async (jar) => {
          const current = await snapshot(jar);
          if (!attempt.installed || current.sent.token !== attempt.installed.token)
            throw new Error("Better Auth login was replaced.");
          await save(result);
        });
        saved = true;
      }
      return result;
    } finally {
      login = undefined;
      if (!saved && attempt.installed) {
        const { token, cookie } = attempt.installed;
        let cleared = false;
        try {
          await take(token);
          cleared = true;
        } finally {
          try {
            await discard(!cleared);
          } finally {
            await revoke(cookie).catch(() => {});
          }
        }
      }
    }
  }
  const merge = (header: string, sent: SentCookies) =>
    serially(async (jar) => {
      if (jar !== sent.jar || jar.generation !== sent.generation) {
        if (vault) throw new Error("Better Auth session ended during the request.");
        return;
      }
      const cookies = await read();
      const before = describe(cookies, jar);
      const matches = before.sent.token === sent.token;
      let rejected = false;
      let changed = false;
      let sessionChanged = false;
      let installed = false;
      const data = new Set<string>();
      for (const [name, value] of parseSetCookieHeader(header)) {
        const normalized = name.replace(/^__(Secure|Host)-/, "");
        if (!normalized.startsWith(prefix + ".") && !normalized.startsWith(prefix + "-")) continue;
        const session = isToken(name) || isData(name);
        if (session && !matches) {
          rejected = true;
          continue;
        }
        if (login && !login.verifying && isToken(name) && value.value === login.initial) continue;
        const expires =
          value["max-age"] !== undefined ? Date.now() + value["max-age"] * 1000 : value.expires?.getTime();
        if (expires !== undefined && expires <= Date.now()) {
          if (!sent.values.has(name) || sent.values.get(name) !== cookies[name]?.value) continue;
          delete cookies[name];
        } else {
          if (isToken(name)) {
            installed = true;
            for (const old of Object.keys(cookies)) if (isToken(old) && old !== name) delete cookies[old];
          }
          if (isData(name)) data.add(name);
          cookies[name] = { value: value.value, expires };
        }
        changed = true;
        if (session && before.sent.values.get(name) !== cookies[name]?.value) sessionChanged = true;
      }
      // A login that leaves the token unchanged must not change any cookie.
      if (login && !login.verifying && !installed && !rejected) return;
      if (changed) {
        // Cached session data belongs to the token it arrived with.
        if (describe(cookies, jar).sent.token !== before.sent.token) {
          for (const name of Object.keys(cookies)) if (isData(name) && !data.has(name)) delete cookies[name];
        }
        const after = describe(cookies, jar);
        const token = after.sent.token;
        const raw = JSON.stringify(cookies);
        if (vault)
          await vault.set(key, raw, () => {
            if (!login || !installed || !token) return;
            // Verification may rotate an already owned token. It never grants
            // ownership of an existing session to an unsuccessful login.
            if (login.verifying ? login.installed?.token === sent.token : token !== login.initial) {
              login.installed = { token, cookie: after.stored };
            }
          });
        else await secureStore.set(key, raw);
        // A plain vault cleanup can bypass this queue while a native write is outstanding.
        if (jar === jars.plain && sent.generation !== jar.generation) {
          await remove(jar);
          if (vault) throw new Error("Better Auth session ended during the write.");
          return;
        }
        if (sessionChanged) notify?.();
      }
      if (vault && rejected) throw new Error("Better Auth session changed during the request.");
    });
  const plugin = {
    id: "flyck-native",
    getActions(_fetch: unknown, store: ClientStore) {
      notify = () => store.notify("$sessionSignal");
      return { getCookie: () => serially(async (jar) => (await snapshot(jar)).stored), clearNativeSession: clear };
    },
    fetchPlugins: [
      {
        id: "flyck-native-fetch",
        name: "Native secure session transport",
        async init(url, request) {
          const target = new URL(url.startsWith("/") ? `${base}${url}` : url, `${base}/`);
          const root = new URL(base);
          if (
            target.origin !== root.origin ||
            !(target.pathname === root.pathname || target.pathname.startsWith(`${root.pathname}/`))
          )
            throw new Error("Better Auth request outside the configured server.");
          const headers = new Headers(
            Object.fromEntries(
              Object.entries(request?.headers ?? {}).filter(
                (entry): entry is [string, string] =>
                  typeof entry[1] === "string" && entry[0].toLowerCase() !== "cookie",
              ),
            ),
          );
          headers.set("expo-origin", `${new URL(options.callbackURL).protocol}//`);
          headers.set("x-skip-oauth-proxy", "true");
          const body = request?.body;
          if (body && typeof body === "object" && "callbackURL" in body) {
            const callback = new URL(options.callbackURL);
            callback.searchParams.set("nr_state", pkce().verifier);
            body.callbackURL = callback.toString();
          }
          const send = async (input: string, init: any) => {
            const fields: Record<string, string> = {};
            new Headers(init?.headers).forEach((value, name) => {
              fields[name] = value;
            });
            return authFetch(String(input), { method: init?.method, headers: fields, body: init?.body });
          };
          const prepared = {
            url,
            options: {
              ...request,
              customFetchImpl: send as never,
              headers,
              credentials: "omit" as const,
              redirect: "error" as const,
            },
          };
          if (target.pathname === root.pathname + "/sign-out") {
            await take(undefined, headers);
            return prepared;
          }
          const { stored, sent } = await serially(snapshot);
          if (login?.installed && sent.token !== login.installed.token)
            throw new Error("Better Auth login was replaced.");
          if (stored) headers.set("cookie", stored);
          sentWith.set(send, sent);
          return prepared;
        },
        hooks: {
          async onSuccess(context) {
            const send: object | undefined = context.request.customFetchImpl;
            const sent = send && sentWith.get(send);
            // Sign-out consumed the jar before sending. Its response has no jar privileges.
            if (!sent) return;
            const header = context.response.headers.get("set-cookie");
            const path = new URL(context.request.url, base).pathname;
            const social = path.endsWith("/sign-in/social");
            if (header && (!login || !social)) await merge(header, sent);
            if (!social || !context.data?.url) return;
            const body =
              typeof context.request.body === "string" ? JSON.parse(context.request.body) : context.request.body;
            const expected = new URL(body.callbackURL);
            if (!expected.searchParams.get("nr_state")) throw new Error("Missing native sign-in state.");
            const authorization = endpoint(context.data.url, options.allowInsecureLocalhost);
            const params = new URLSearchParams({ authorizationURL: authorization });
            // Keep the adapter's authorization state local to this attempt.
            // A cancelled browser must leave every cookie unchanged.
            const isState = (name: string) => name.replace(/^__(Secure|Host)-/, "") === prefix + ".oauth_state";
            const temporary =
              login && header ? Array.from(parseSetCookieHeader(header)).find(([name]) => isState(name)) : undefined;
            const oauthState =
              temporary?.[1].value ?? Object.entries(await serially(read)).find(([name]) => isState(name))?.[1].value;
            if (oauthState) params.set("oauthState", oauthState);
            const result = await openAuthSession(`${base}/expo-authorization-proxy?${params.toString()}`, {
              callback: options.callbackURL,
            });
            if (result === "cancel") return;
            const callback = new URL(result);
            if (
              callback.protocol !== expected.protocol ||
              callback.host !== expected.host ||
              callback.pathname !== expected.pathname ||
              callback.hash ||
              callback.searchParams.getAll("nr_state").length !== 1 ||
              callback.searchParams.get("nr_state") !== expected.searchParams.get("nr_state")
            )
              throw new Error("Invalid Better Auth callback state.");
            const returned = callback.searchParams.get("cookie");
            if (!returned) throw new Error("Missing Better Auth session cookie.");
            await merge(returned, sent);
          },
        },
      },
    ],
  } satisfies BetterAuthClientPlugin;
  return {
    plugin,
    take,
    wiping,
    withLogin,
    verify: () => {
      if (!login?.installed) return false;
      login.verifying = true;
      return true;
    },
  };
}

export interface BetterAuthUser {
  id: string;
  email: string;
  [field: string]: unknown;
}
export type BetterAuthSignIn = { provider: string } | { email: string; password: string };

/** Router adapter paired with the same native plugin apps can install in their own client. */
/**
 * Better Auth's client checks `Request.prototype` once, while it is created. Nitro UI's runtime has
 * no global `Request`, and this adapter's native transport never builds one, so a stand-in exists
 * only for that check.
 */
function withoutGlobalRequest<T>(create: () => T): T {
  const scope = globalThis as { Request?: unknown };
  if (scope.Request !== undefined) return create();
  scope.Request = class Request {};
  try {
    return create();
  } finally {
    delete scope.Request;
  }
}

export function createBetterAuthAdapter(options: BetterAuthOptions) {
  const base = endpoint(options.baseURL, options.allowInsecureLocalhost).replace(/\/$/, "");
  const storageKey = options.storageKey ?? `flyck.better-auth:${options.baseURL.replace(/\/$/, "")}`;
  // The session cookie is a credential too: it sits in the same vault as the session, so the
  // biometric lock protects both with one prompt.
  const key = cookieKey(options, base);
  const jars = cookieJars(key);
  const vault = createCredentialVault(storageKey + ".protected", [storageKey, key], {
    key,
    move: jars.move,
    clearPlain: jars.clearPlain,
  });
  const { plugin, take, wiping, withLogin, verify } = createNativeClient(options, vault);
  const client = withoutGlobalRequest(() => createAuthClient({ baseURL: options.baseURL, plugins: [plugin] }));
  const session = async (): Promise<StoredSession<BetterAuthUser> | null> => {
    let response;
    try {
      response = await client.getSession({ query: { disableCookieCache: true } });
    } catch {
      throw new Error("Better Auth session request failed.");
    }
    if (response.error) throw new Error("Better Auth session request failed.");
    if (!response.data) return null;
    const { user, session: current } = response.data;
    const expiresAt = new Date(current.expiresAt).getTime();
    if (
      typeof user?.id !== "string" ||
      typeof current.token !== "string" ||
      !current.token ||
      !Number.isFinite(expiresAt)
    )
      throw new Error("Invalid Better Auth session response.");
    if (expiresAt <= Date.now()) return null;
    return { session: { user, expiresAt }, accessToken: current.token };
  };
  const revoke = async (cookie?: string) => {
    if (!cookie) return;
    // The ordinary client would consume the jar again, possibly revoking a later login.
    const response = await authFetch(base + "/sign-out", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "expo-origin": new URL(options.callbackURL).protocol + "//",
        "x-skip-oauth-proxy": "true",
        cookie,
      },
      body: "{}",
    });
    if (!response.ok) throw new Error("Better Auth sign-out failed.");
  };
  return sessionAdapter<BetterAuthUser, BetterAuthSignIn>({
    storageKey,
    vault,
    cookies: {
      take: () => take(),
      wiping: (remove) => wiping(remove, jars.protectedJar),
      withLogin: (run, save, discard) => withLogin(run, save, revoke, discard),
    },
    async login(input) {
      try {
        const result =
          "provider" in input
            ? await client.signIn.social({
                provider: input.provider,
                callbackURL: options.callbackURL,
                disableRedirect: true,
              })
            : await client.signIn.email(input);
        if (result.error) throw new Error(`the server answered ${result.error.status}`);
      } catch (cause) {
        // The reason, such as a status or a keychain error, says whether the server or the device failed.
        const reason = cause instanceof Error && cause.message ? ` (${cause.message})` : "";
        throw new Error(`Better Auth sign-in failed.${reason}`, { cause });
      }
      return verify() ? session() : null;
    },
    refresh: session,
    logout: (_stored, cookie) => revoke(cookie),
  });
}
