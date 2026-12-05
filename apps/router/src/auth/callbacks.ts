/**
 * Login callback URLs, which `openAuthSession` consumes and routing never sees. The router asks
 * here before it routes an incoming URL (R195), so a callback Android delivers to the activity
 * reaches the pending sign-in instead of becoming a screen.
 */

const pending = new Map<string, (url: string) => void>();
const known = new Set<string>();

/** Whether `url` is `callback` or below it: `myapp://auth/callback?code=…` but not `…/callbackevil`. */
export function isUnderCallback(url: string, callback: string): boolean {
  if (url.length < callback.length) return false;
  if (url.slice(0, callback.length).toLowerCase() !== callback.toLowerCase()) return false;
  return url.length === callback.length || /^[/?#]/.test(url.slice(callback.length));
}

// followups — begin
/**
 * Marks the plugin's `auth.callback` URLs as callbacks before the router starts, so one the
 * system delivers on the cold start after a killed sign-in is dropped instead of routed.
 */
export function registerAuthCallbacks(callbacks: readonly string[]): void {
  for (const callback of callbacks) known.add(callback);
}
// followups — end

/** Waits for `callback`'s URL; returns a function that stops waiting. */
export function awaitCallback(callback: string, resolve: (url: string) => void): () => void {
  known.add(callback);
  pending.set(callback, resolve);
  return () => {
    if (pending.get(callback) === resolve) pending.delete(callback);
  };
}

/** Whether `url` is a login callback, without completing the pending sign-in. */
export function isAuthCallback(url: string): boolean {
  for (const callback of known) if (isUnderCallback(url, callback)) return true;
  return false;
}

/**
 * Takes an incoming URL that is a login callback: it completes the pending sign-in when there is
 * one. Returns true when the URL is a callback and must not route.
 */
export function claimAuthCallback(url: string): boolean {
  for (const callback of known) {
    if (!isUnderCallback(url, callback)) continue;
    const resolve = pending.get(callback);
    pending.delete(callback);
    resolve?.(url);
    return true;
  }
  return false;
}
