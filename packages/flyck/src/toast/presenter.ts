import { createToastQueue, type QueuedToast, type ToastRouter } from "./queue";
import type { ResolvedToast } from "./resolve";

/** Where toasts go once resolved: the overlay's queue, or Android's Snackbar. */
export interface ToastPresenter {
  /**
   * Shows `toast` with Android's Snackbar and returns what dismisses it, or undefined to use the
   * overlay. `onDismissed` must run once the Snackbar is gone, whether it timed out, was swiped
   * away, replaced, acted on or dismissed.
   */
  snackbar?(toast: ResolvedToast, onDismissed: () => void): (() => void) | undefined;
  /** A toast became visible: play its haptic and announce it to VoiceOver and TalkBack. */
  shown?(toast: ResolvedToast): void;
}

let presenter: ToastPresenter = {};
const announced = (entry: QueuedToast) => presenter.shown?.(entry.toast);

/** The toasts the overlay shows. */
export const toastQueue = createToastQueue({ onShow: announced });

/** Installs where toasts render beyond the overlay's queue; flyck/entry does this. */
export function setToastPresenter(next: ToastPresenter) {
  presenter = next;
}

let snackbarCounter = 0;
const snackbars = new Map<string, () => void>();

/** Hands a resolved toast to the presenter's Snackbar, else to the overlay's queue; returns its id. */
export function presentToast(resolved: ResolvedToast, maxVisible: number, router?: ToastRouter): string {
  const id = `snackbar-${snackbarCounter + 1}`;
  let gone = false;
  const dismissSnackbar = presenter.snackbar?.(resolved, () => {
    gone = true;
    snackbars.delete(id);
  });
  if (dismissSnackbar !== undefined) {
    snackbarCounter++;
    if (!gone) snackbars.set(id, dismissSnackbar);
    presenter.shown?.(resolved);
    return id;
  }
  return toastQueue.show(resolved, maxVisible, router);
}

/** Removes a toast, on screen, waiting or in a Snackbar. */
export function dismissToast(id: string): void {
  const dismissSnackbar = snackbars.get(id);
  snackbars.delete(id);
  dismissSnackbar?.();
  toastQueue.dismiss(id);
}
