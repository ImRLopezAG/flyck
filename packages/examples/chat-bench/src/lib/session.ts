import { createAuth, secureStore, type AuthAdapter, type AuthSession } from "@flyck/auth";
import { persistedStateLoaded, settingsLoaded } from "./persist";
import { getPreferences } from "./preferences";
import { phoneDigits, validateSignIn, type SignInOptions } from "./sign-in";

/** The signed-in user of the local provider. Generated, never a real person. */
export interface ChatUser {
  id: string;
  phone: string;
}

export { CODE_LENGTH, SignInError, validateSignIn, type SignInOptions } from "./sign-in";

const SESSION_KEY = "flyck-chat.session";

let session: AuthSession<ChatUser> | null = null;
let sessionRevision = 0;
const listeners = new Set<(session: AuthSession<ChatUser> | null) => void>();

/** Keeps the session where a cold start finds it. Unsigned simulator builds have no Keychain. */
async function store(next: AuthSession<ChatUser> | null) {
  try {
    if (next === null) await secureStore.delete(SESSION_KEY);
    else await secureStore.set(SESSION_KEY, JSON.stringify(next.user));
  } catch {
    // Without a Keychain the session lasts until the app quits.
  }
}

/**
 * A local, offline provider: a phone number and any 6-digit code sign in, with no server. A real
 * app swaps in `@flyck/auth/oidc` or `@flyck/auth/workos` behind the same screens.
 */
export const localAdapter: AuthAdapter<ChatUser, SignInOptions> = {
  getSession: async () => {
    // Overlap Keychain/Keystore I/O with database startup. The biometric lock still reads the
    // restored preferences before we return, even if the secure store is unavailable.
    const revision = sessionRevision;
    const [kept] = await Promise.all([
      session === null ? secureStore.get(SESSION_KEY).catch(() => undefined) : undefined,
      settingsLoaded,
    ]);
    if (session === null && revision === sessionRevision && kept !== undefined) {
      try {
        session = { user: JSON.parse(kept) as ChatUser };
      } catch {
        // A damaged session starts signed out.
      }
    }
    return session;
  },
  signIn: async (options) => {
    const error = validateSignIn(options);
    if (error !== undefined) throw error;
    const revision = ++sessionRevision;
    await persistedStateLoaded;
    if (revision !== sessionRevision) return session;
    const digits = phoneDigits(options.phone);
    session = { user: { id: `user-${digits}`, phone: options.phone.trim() } };
    await store(session);
    return session;
  },
  signOut: async () => {
    sessionRevision++;
    session = null;
    await store(null);
  },
  getToken: async () => (session === null ? null : `local-${session.user.id}`),
  onChange: (listener) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
};

export const auth = createAuth(localAdapter, {
  // Settings › Privacy › App lock. Read on start, sign-in and each return from the background.
  biometric: {
    enabled: () => getPreferences().appLock,
    lockAfter: "15s",
    prompt: "Unlock Flyck Chat",
  },
});

/** The test user device harnesses sign in as, so they reach the conversation directly. */
export const TEST_USER: ChatUser = { id: "user-15550100100", phone: "+1 555 0100 100" };

/**
 * Starts the app signed in as {@link TEST_USER}, for device harnesses: call it before the first
 * render. It also works after the session was read, through a normal sign-in.
 */
export function startTestSession() {
  session = { user: TEST_USER };
  if (auth.state().status === "signedOut") {
    void auth.signIn({ phone: TEST_USER.phone, code: "000000" });
  }
}
