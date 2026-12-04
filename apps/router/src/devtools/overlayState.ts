let visible = false;
const listeners = new Set<() => void>();

/** Whether the on-device URL overlay is shown; the devtools panel toggles it. */
export const overlayVisible = () => visible;

export function setOverlayVisible(next: boolean) {
  if (next === visible) return;
  visible = next;
  for (const listener of listeners) listener();
}

export function subscribeOverlay(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
