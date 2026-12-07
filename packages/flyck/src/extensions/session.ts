import { publishInstrumentation } from "../router/featureEvents";
/**
 * The app's current session as telemetry and the devtools see it: a status and a user id, never
 * a token. `createAuth` publishes it; telemetry identifies the user and the devtools show it.
 */
export interface AuthSummary {
  status: "loading" | "signedIn" | "signedOut";
  userId?: string;
  /** Milliseconds since the epoch, when the adapter reports one. */
  expiresAt?: number;
}

let current: AuthSummary | undefined;
const observers = new Set<(summary: AuthSummary) => void>();

/** The latest session summary, or undefined when the app uses no `createAuth`. */
export const currentAuth = () => current;

/** Calls `observer` with each settled session change. Returns a function that stops. */
export function observeAuth(observer: (summary: AuthSummary) => void): () => void {
  observers.add(observer);
  return () => {
    observers.delete(observer);
  };
}

export function publishAuth(summary: AuthSummary) {
  const changed = current?.status !== summary.status || current.userId !== summary.userId;
  current = summary;
  if (!changed || summary.status === "loading") return;
  publishInstrumentation({ type: "auth", ...summary });
  for (const observer of observers) observer(summary);
}
