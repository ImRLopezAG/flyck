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
/** The last summary observers heard; a loading phase between two equal ones is no change. */
let settled: AuthSummary | undefined;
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
  current = summary;
  if (summary.status === "loading") return;
  if (settled?.status === summary.status && settled.userId === summary.userId) return;
  settled = summary;
  publishInstrumentation({ type: "auth", ...summary });
  for (const observer of Array.from(observers)) {
    try {
      observer(summary);
    } catch (error) {
      console.error("flyck: an auth observer failed.", error);
    }
  }
}
