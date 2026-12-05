import { publishAuth } from "./session";

/** A signed-in session as an adapter reports it. Tokens stay in the adapter and `secureStore`. */
export interface AuthSession<TUser> {
  user: TUser;
  /** When the session ends unless refreshed, in milliseconds since the epoch. */
  expiresAt?: number;
}

/**
 * What a provider implements to plug into the router. nitro-router/auth/workos, /better-auth and
 * /oidc ship adapters; any other provider can implement this.
 */
export interface AuthAdapter<TUser, TSignInOptions = void> {
  /** The stored session, or null when signed out. Called once on start, inside the splash. */
  getSession(): Promise<AuthSession<TUser> | null>;
  signIn(options: TSignInOptions): Promise<AuthSession<TUser> | null>;
  signOut(): Promise<void>;
  /**
   * An access token, refreshed first when it has expired, or null when there is no session or
   * it can no longer be refreshed.
   */
  getToken(): Promise<string | null>;
  /** Reports sessions that change outside `signIn` and `signOut`, such as a revoked refresh. */
  onChange(listener: (session: AuthSession<TUser> | null) => void): () => void;
}

export type AuthState<TUser> =
  | { status: "loading"; user: null; session: null }
  | { status: "signedOut"; user: null; session: null }
  | { status: "signedIn"; user: TUser; session: AuthSession<TUser> };

/** What a route's `context.auth` holds: the session state plus `getToken`. */
export type AuthContext<TUser> = AuthState<TUser> & { getToken: () => Promise<string | null> };

export interface CreateAuthOptions<TUser> {
  /** The id telemetry identifies the user by. Defaults to the user's `id` when it is a string. */
  userId?: (user: TUser) => string | undefined;
}

export interface Auth<TUser, TSignInOptions = void> {
  /** Settles once the stored session was read. `__root` waits for it before the first load. */
  readonly ready: Promise<void>;
  state: () => AuthState<TUser>;
  /** The state with `getToken`, as routes read it from `context.auth`. */
  context: () => AuthContext<TUser>;
  signIn: (options: TSignInOptions) => Promise<AuthState<TUser>>;
  signOut: () => Promise<void>;
  /** The adapter's token; concurrent callers share one refresh. Null signs the app out. */
  getToken: () => Promise<string | null>;
  /** Calls `listener` after each change of session. Returns a function that stops. */
  subscribe: (listener: (state: AuthState<TUser>, previous: AuthState<TUser>) => void) => () => void;
}

export type AnyAuth = Auth<any, any>;

const LOADING = { status: "loading", user: null, session: null } as const;
const SIGNED_OUT = { status: "signedOut", user: null, session: null } as const;

function defaultUserId(user: unknown): string | undefined {
  const id = (user as { id?: unknown } | null)?.id;
  return typeof id === "string" ? id : undefined;
}

/**
 * Wraps an adapter for the router. Pass the result to `__root` as `auth`: its state reaches every
 * route as `context.auth`, and sign-in, sign-out and token expiry invalidate the router.
 */
export function createAuth<TUser, TSignInOptions = void>(
  adapter: AuthAdapter<TUser, TSignInOptions>,
  options: CreateAuthOptions<TUser> = {},
): Auth<TUser, TSignInOptions> {
  const userId = options.userId ?? defaultUserId;
  let state: AuthState<TUser> = LOADING;
  const listeners = new Set<(state: AuthState<TUser>, previous: AuthState<TUser>) => void>();
  let refreshing: Promise<string | null> | undefined;

  const set = (session: AuthSession<TUser> | null) => {
    const previous = state;
    if (session === null && previous.status === "signedOut") return;
    // `signIn` sets the session the adapter's `onChange` may already have reported.
    if (session !== null && previous.session === session) return;
    state = session === null ? SIGNED_OUT : { status: "signedIn", user: session.user, session };
    // A refresh started for the previous session must not be shared with, or end, this one.
    refreshing = undefined;
    publishAuth(
      state.status === "signedIn"
        ? { status: "signedIn", userId: userId(state.user), expiresAt: state.session.expiresAt }
        : { status: state.status },
    );
    for (const listener of listeners) listener(state, previous);
  };

  publishAuth({ status: "loading" });
  adapter.onChange(set);
  const ready = adapter.getSession().then(
    (session) => {
      if (state.status === "loading") set(session);
    },
    (error: unknown) => {
      if (process.env.NODE_ENV !== "production") console.warn("nitro-router: reading the session failed.", error);
      if (state.status === "loading") set(null);
    },
  );

  const getToken = () => {
    if (refreshing !== undefined) return refreshing;
    const session = state.session;
    const refresh: Promise<string | null> = adapter.getToken().then(
      (token) => {
        if (refreshing === refresh) refreshing = undefined;
        // A session whose token cannot be refreshed has ended.
        if (token === null && state.status === "signedIn" && state.session === session) set(null);
        return token;
      },
      (error: unknown) => {
        if (refreshing === refresh) refreshing = undefined;
        throw error;
      },
    );
    refreshing = refresh;
    return refresh;
  };

  return {
    ready,
    state: () => state,
    context: () => ({ ...state, getToken }),
    async signIn(signInOptions) {
      await ready;
      const session = await adapter.signIn(signInOptions);
      if (session !== null) set(session);
      return state;
    },
    async signOut() {
      await ready;
      await adapter.signOut();
      set(null);
    },
    getToken,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
