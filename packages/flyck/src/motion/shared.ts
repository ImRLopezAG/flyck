import type { ViewRef } from "nitro-ui-renderer";
import { loadHybrid } from "../native/hybrid";
import type { SharedSnapshot } from "../specs/SharedSnapshot.nitro";
import { getAccessibility } from "../a11y/state";

const pending = new Map<string, SharedSnapshot>();
const snapshot = () => loadHybrid<SharedSnapshot>("SharedSnapshot");

export function markSensitive(view: ViewRef, sensitive: boolean) {
  snapshot()?.setSensitive(view, sensitive);
}

// React destroys layout effects before creating replacements. Capture while the old
// host is still attached, then discard unmatched handles at the end of this commit.
export function leave(id: string, view: ViewRef) {
  const { reduceMotion, screenReader } = getAccessibility();
  if (reduceMotion || screenReader || pending.size >= 4) return;
  const handle = snapshot();
  if (!handle?.capture(view)) return;
  pending.get(id)?.cancel();
  pending.set(id, handle);
  queueMicrotask(() => {
    if (pending.get(id) !== handle) return;
    pending.delete(id);
    handle.cancel();
  });
}

export function enter(id: string, view: ViewRef, duration: number) {
  const handle = pending.get(id);
  if (!handle) return;
  pending.delete(id);
  handle.play(view, Math.min(duration, 2));
  return () => handle.cancel();
}
