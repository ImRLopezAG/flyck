import { createAuthClient, type BetterAuthClientPlugin, type ClientStore } from "better-auth/client";
import { parseSetCookieHeader } from "better-auth/cookies/utils";
import { authFetch, endpoint, sessionAdapter, type StoredSession } from "../adapter-session";
import { openAuthSession, pkce, secureStore } from "../native";
import { createCredentialVault } from "../vault";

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
export function nativeClient(options: BetterAuthOptions): NativeClientPlugin {
  return createNativeClient(options, secureStore);
}

const cookieKey = (options: BetterAuthOptions, base: string) =>
  `${options.storageKey ?? `flyck.better-auth:${base}`}:cookies`;

interface CookieStore {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

interface JarState {
  /** Bumped as a clear is asked for and as its delete ends: a session cookie read before is an ended session's. */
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

function createNativeClient(options: BetterAuthOptions, jarStore: CookieStore): NativeClientPlugin {
  const base = endpoint(options.baseURL, options.allowInsecureLocalhost).replace(/\/$/, "");
  const key = cookieKey(options, base);
  const prefix = options.cookiePrefix ?? "better-auth";
  const jar = jarState(key);
  const serially = <T>(fn: () => Promise<T>): Promise<T> => {
    const next = jar.queue.then(fn);
    jar.queue = next.catch(() => {});
    return next;
  };
  let notify: (() => void) | undefined;
  /** Only inside `serially`, as is `cookie`. */
  const read = async (): Promise<Record<string, Cookie>> => {
    const raw = await jarStore.get(key);
    try {
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  };
  /** The requests sent with a session cookie, by their fetch function, and the jar's generation when it was read. */
  const sentWith = new WeakMap<object, number>();
  /** Ends the session: responses to requests it sent no longer change the jar. */
  const clear = () => {
    jar.generation += 1;
    // After a merge that is already writing, so its cookies are deleted too.
    return serially(async () => {
      try {
        await jarStore.delete(key);
      } finally {
        // A request queued before this delete read the cookie after the first bump.
        jar.generation += 1;
      }
    });
  };
  const cookie = async () =>
    Object.entries(await read())
      .filter(([, c]) => c.expires === undefined || c.expires > Date.now())
      .map(([name, c]) => `${name}=${c.value}`)
      .join("; ");
  const merge = (header: string, sent?: number) => {
    const ended = () => sent !== undefined && sent !== jar.generation;
    return serially(async () => {
      const cookies = await read();
      const sessionValues = () =>
        JSON.stringify(
          Object.entries(cookies)
            .filter(([name]) => /session_(token|data)/.test(name))
            .map(([name, cookie]) => [name, cookie.value])
            .sort(([a], [b]) => a!.localeCompare(b!)),
        );
      const previous = sessionValues();
      for (const [name, value] of parseSetCookieHeader(header)) {
        const normalized = name.replace(/^__(Secure|Host)-/, "");
        if (!normalized.startsWith(`${prefix}.`) && !normalized.startsWith(`${prefix}-`)) continue;
        const expires =
          value["max-age"] !== undefined ? Date.now() + value["max-age"] * 1000 : value.expires?.getTime();
        if (expires !== undefined && expires <= Date.now()) delete cookies[name];
        else cookies[name] = { value: value.value, expires };
      }
      if (ended()) return;
      await jarStore.set(key, JSON.stringify(cookies));
      if (previous !== sessionValues()) notify?.();
    });
  };
  return {
    id: "flyck-native",
    getActions(_fetch: unknown, store: ClientStore) {
      notify = () => store.notify("$sessionSignal");
      return { getCookie: () => serially(cookie), clearNativeSession: clear };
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
          const { sent, stored } = await serially(async () => ({ sent: jar.generation, stored: await cookie() }));
          if (stored) headers.set("cookie", stored);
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
          // Without a session cookie, a response can only start a session, not bring an ended one back.
          if (/session_token=/.test(stored)) sentWith.set(send, sent);
          return {
            url,
            options: {
              ...request,
              customFetchImpl: send as never,
              headers,
              credentials: "omit" as const,
              redirect: "error" as const,
            },
          };
        },
        hooks: {
          async onSuccess(context) {
            const header = context.response.headers.get("set-cookie");
            const send: object | undefined = context.request.customFetchImpl;
            if (header) await merge(header, send && sentWith.get(send));
            const path = new URL(context.request.url, base).pathname;
            if (path.endsWith("/sign-out")) {
              await clear();
              return;
            }
            if (!path.endsWith("/sign-in/social") || !context.data?.url) return;
            const body =
              typeof context.request.body === "string" ? JSON.parse(context.request.body) : context.request.body;
            const expected = new URL(body.callbackURL);
            if (!expected.searchParams.get("nr_state")) throw new Error("Missing native sign-in state.");
            const authorization = endpoint(context.data.url, options.allowInsecureLocalhost);
            const params = new URLSearchParams({ authorizationURL: authorization });
            const cookies = await serially(read);
            const oauthState = Object.entries(cookies).find(
              ([name]) => name.replace(/^__(Secure|Host)-/, "") === `${prefix}.oauth_state`,
            );
            if (oauthState) params.set("oauthState", oauthState[1].value);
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
            await merge(returned);
          },
        },
      },
    ],
  } satisfies BetterAuthClientPlugin;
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
  const vault = createCredentialVault(`${storageKey}.protected`, [storageKey, cookieKey(options, base)]);
  const plugin = createNativeClient(options, vault);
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
  return sessionAdapter<BetterAuthUser, BetterAuthSignIn>({
    storageKey,
    vault,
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
      return session();
    },
    refresh: session,
    async logout() {
      try {
        await client.signOut();
      } catch {
        throw new Error("Better Auth sign-out failed.");
      } finally {
        await client.clearNativeSession();
      }
    },
  });
}
