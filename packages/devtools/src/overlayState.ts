import { createStore } from "flyck/store";

/** Whether the on-device URL overlay is shown, as a store. */
export const overlayStore = createStore(false);

/** Whether the on-device URL overlay is shown; the devtools panel toggles it. */
export const overlayVisible = () => overlayStore.state;

export function setOverlayVisible(next: boolean) {
  overlayStore.setState(() => next);
}

export function subscribeOverlay(listener: () => void) {
  const subscription = overlayStore.subscribe(() => listener());
  return () => subscription.unsubscribe();
}
