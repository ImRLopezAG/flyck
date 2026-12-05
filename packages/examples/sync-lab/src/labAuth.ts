import { createAuth, type AuthSession } from "nitro-router/auth";

type LabUser = { id: string };

let session: AuthSession<LabUser> | null = null;

/** An in-memory session for the flags and telemetry labs: sign in as any user id, no server. */
export const labAuth = createAuth<LabUser, { id: string }>({
  getSession: async () => session,
  signIn: async ({ id }) => (session = { user: { id } }),
  signOut: async () => {
    session = null;
  },
  getToken: async () => (session === null ? null : `lab-${session.user.id}`),
  onChange: () => () => {},
});
