import { createAuth, secureStore, type AuthSession } from "nitro-router/auth";

type LabUser = { id: string };

let session: AuthSession<LabUser> | null = null;

// biometric — begin
/** The biometric lab's settings, kept in the secure store so a cold start finds them. */
export const BIOMETRIC_USER = "biometric-lab.user";
export const BIOMETRIC_ENABLED = "biometric-lab.enabled";
export const biometricLab = { enabled: false };
// biometric — end

/**
 * An in-memory session for the flags and telemetry labs: sign in as any user id, no server. The
 * biometric lab keeps its user across launches, so a cold start can show the lock.
 */
export const labAuth = createAuth<LabUser, { id: string }>(
  {
    getSession: async () => {
      // biometric — begin
      try {
        biometricLab.enabled = (await secureStore.get(BIOMETRIC_ENABLED)) === "1";
        const kept = await secureStore.get(BIOMETRIC_USER);
        if (session === null && kept !== undefined) session = { user: { id: kept } };
      } catch {
        // Unsigned simulator builds have no Keychain; the lab starts signed out.
      }
      // biometric — end
      return session;
    },
    signIn: async ({ id }) => (session = { user: { id } }),
    signOut: async () => {
      session = null;
      // biometric — begin
      await secureStore.delete(BIOMETRIC_USER).catch(() => {});
      // biometric — end
    },
    getToken: async () => (session === null ? null : `lab-${session.user.id}`),
    onChange: () => () => {},
  },
  {
    // biometric — begin
    biometric: { enabled: () => biometricLab.enabled, lockAfter: "10s", prompt: "Unlock Sync Lab" },
    // biometric — end
  },
);
