import { publishAuth } from "./session";
// biometric — begin
import type { AdapterCredentials } from "./vault";
import { createBiometricLock, type BiometricLock, type BiometricLockOptions, type LockHost } from "./lock/createLock";
// biometric — end

/** A signed-in session as an adapter reports it. Tokens stay in the adapter and `secureStore`. */
export interface AuthSession<TUser> {
  user: TUser;
  /** When the session ends unless refreshed, in milliseconds since the epoch. */
  expiresAt?: number;
}

/**
 * What a provider implements to plug into the router. @flyck/auth/workos, /better-auth and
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
  // biometric — begin
  /**
   * Lets the biometric lock store the adapter's tokens behind biometrics. The built-in adapters
   * provide it through their credential vault. Without it the lock still holds `getToken`
   * until the unlock, but the tokens are stored as the adapter stores them.
   */
  credentials?: AdapterCredentials;
  // biometric — end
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
  // biometric — begin
  /**
   * Puts the session behind Face ID, Touch ID or BiometricPrompt. On cold start the splash
   * stays until the unlock; a cancel shows the lock screen. The app locks again after
   * `lockAfter` in the background, and the app switcher never shows its content.
   */
  biometric?: BiometricLockOptions;
  /** The clock `lockAfter` is measured with; for tests. */
  now?: () => number;
  // biometric — end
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
  // biometric — begin
  /** The biometric lock, when `biometric` was given. */
  readonly lock: BiometricLock | undefined;
  // biometric — end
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

  const sameUser = (a: TUser, b: TUser) => {
    const id = userId(a);
    return id !== undefined ? id === userId(b) : JSON.stringify(a) === JSON.stringify(b);
  };
  const set = (session: AuthSession<TUser> | null) => {
    const previous = state;
    if (session === null && previous.status === "signedOut") return;
    // `signIn` sets the session the adapter's `onChange` may already have reported.
    if (session !== null && previous.session === session) return;
    state = session === null ? SIGNED_OUT : { status: "signedIn", user: session.user, session };
    publishAuth(
      state.status === "signedIn"
        ? { status: "signedIn", userId: userId(state.user), expiresAt: state.session.expiresAt }
        : { status: state.status },
    );
    // A refresh of the same user's session updates the state quietly: listeners such as the
    // router reload every match, which only a change of status or of user calls for.
    if (previous.status === "signedIn" && state.status === "signedIn" && sameUser(previous.user, state.user)) return;
    for (const listener of listeners) listener(state, previous);
  };

  // biometric — begin
  // Ends the session the lock can no longer open, such as after a new fingerprint was enrolled.
  const endSession = async () => {
    try {
      await adapter.signOut();
    } catch {
      if (process.env.NODE_ENV !== "production") console.warn("flyck: signing out failed.");
    }
    set(null);
  };
  let lockHost: LockHost | undefined;
  let held: AuthSession<TUser> | null = null;
  const credentials = options.biometric !== undefined ? adapter.credentials : undefined;
  if (options.biometric !== undefined) {
    lockHost = createBiometricLock(options.biometric, {
      now: options.now,
      credentials,
      onInvalidated: endSession,
      hasSession: () => state.status === "signedIn" || (state.status === "loading" && held !== null),
    });
  }
  // biometric — end
  publishAuth({ status: "loading" });
  adapter.onChange((session) => {
    // biometric — begin
    if (session === null && state.status === "signedIn") void lockHost?.signedOut();
    // biometric — end
    set(session);
  });
  // biometric — begin
  // `enabled()` is read inside `ready`, not while `createAuth` runs, so a setting hydrated
  // asynchronously still decides whether the protected item is the one read.
  const configured = Promise.resolve().then(() => {
    const biometric = options.biometric;
    if (biometric === undefined) return;
    credentials?.configure(
      biometric.enabled() ? { allowDeviceCredential: biometric.allowDeviceCredential === true } : null,
    );
  });
  // biometric — end
  const ready = configured
    .then(() => adapter.getSession())
    .then(
      async (session) => {
        // biometric — begin
        // The splash stays while the cold-start prompt shows; a cancel leaves the app locked.
        held = session;
        if (session !== null && lockHost !== undefined) await lockHost.start();
        held = null;
        // Signed out: no protected item from an earlier session may outlive it, and the vault
        // opens empty, so a sign-in stores its own tokens.
        if (session === null && credentials !== undefined) await credentials.wipe().catch(() => {});
        // biometric — end
        if (state.status === "loading") set(session);
      },
      () => {
        // native-ui — begin
        // An unreadable session at launch is a signed-out start, as after a fresh install or on an
        // unsigned simulator without a Keychain, so it logs quietly instead of raising a warning
        // before the user has done anything.
        if (process.env.NODE_ENV !== "production")
          console.info("flyck: no session could be read; starting signed out.");
        // native-ui — end
        if (state.status === "loading") set(null);
      },
    );

  // Mutations take their place at call time. A failed early wipe may reject the
  // caller immediately, but the next mutation still waits for all earlier places.
  let pendingLogins = 0;
  let mutations: Promise<void> | undefined = ready;
  void ready.then(() => {
    if (mutations === ready) mutations = undefined;
  });
  let reading: { promise: Promise<string | null>; cancel: () => void } | undefined;
  function mutate<T>(start: (previous: Promise<void>) => Promise<T>) {
    reading?.cancel();
    reading = undefined;
    const previous = mutations ?? Promise.resolve();
    const result = start(previous);
    const tail = previous
      .then(() => result)
      .then(
        () => {},
        () => {},
      );
    mutations = tail;
    const done = () => {
      if (mutations === tail) mutations = undefined;
    };
    void result.then(done, () => tail.then(done));
    return result;
  }
  const getToken = () => {
    if (reading) return reading.promise;
    let resolve!: (token: string | null) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<string | null>((ok, fail) => {
      resolve = ok;
      reject = fail;
    });
    const request = { promise, cancel: () => resolve(null) };
    reading = request;
    const read = async () => {
      try {
        if (mutations) await mutations;
        if (reading !== request) return;
        // biometric — begin
        while (lockHost?.status() === "locked") {
          await lockHost.whenUnlocked();
          if (reading !== request) return;
        }
        // biometric — end
        const token = await adapter.getToken();
        if (reading !== request) return;
        reading = undefined;
        resolve(token);
        if (token === null && state.status === "signedIn") set(null);
      } catch (error) {
        if (reading === request) reading = undefined;
        reject(error);
      }
    };
    void read();
    return promise;
  };

  return {
    ready,
    state: () => state,
    context: () => ({ ...state, getToken }),
    signIn: (signInOptions) => {
      pendingLogins++;
      return mutate(async (previous) => {
        try {
          await previous;
          const session = await adapter.signIn(signInOptions);
          if (session !== null) set(session);
          // biometric — begin
          if (session !== null)
            await lockHost?.signedIn().catch(() => {
              if (process.env.NODE_ENV !== "production") console.warn("flyck: protecting the session failed.");
            });
          // biometric — end
          return state;
        } finally {
          pendingLogins--;
        }
      });
    },
    signOut: () =>
      mutate(async (previous) => {
        // biometric — begin
        if (credentials?.signOutAfter) {
          const pendingLogin = pendingLogins > 0;
          if (state.status === "loading" && lockHost?.status() !== "locked") await ready;
          await credentials.signOutAfter(previous, pendingLogin);
        } else
        // biometric — end
        {
          await previous;
          await adapter.signOut();
        }
        set(null);
        // biometric — begin
        await lockHost?.signedOut();
        // biometric — end
      }),
    getToken,
    // biometric — begin
    lock: lockHost,
    // biometric — end
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
