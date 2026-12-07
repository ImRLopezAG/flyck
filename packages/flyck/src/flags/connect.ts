import { observeAuth } from "../extensions/session";
import { currentFlags, currentFlagsOptions, isGatedFlag } from "./registry";

interface FlagsRouter {
  launched: Promise<void>;
  invalidate(): Promise<void>;
  subscribeAppState(listener: (state: string) => void): () => void;
}

/**
 * Keeps the app's flags fresh for a router: fetches once at start and again each time the app
 * returns to the foreground or the signed-in user changes. A change to a flag some route's
 * `flag` option reads reloads the router, so a screen turned on opens and one turned off is not
 * found. Returns a function that stops.
 */
export function connectFlags(router: FlagsRouter): () => void {
  const store = currentFlags();
  if (store === undefined) return () => {};
  let active = true;
  const stops = [
    store.subscribe((changed) => {
      if (!changed.some(isGatedFlag)) return;
      void router.launched.then(() => {
        if (active) void router.invalidate();
      });
    }),
    observeAuth(() => void store.refresh()),
  ];
  if ((currentFlagsOptions()?.refresh ?? "onForeground") === "onForeground") {
    stops.push(
      router.subscribeAppState((state) => {
        if (state === "active") void store.refresh();
      }),
    );
  }
  void store.refresh();
  return () => {
    active = false;
    for (const stop of stops) stop();
  };
}
