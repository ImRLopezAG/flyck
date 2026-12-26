import { createStore, type Readable } from "@tanstack/store";
import type { ResolvedToast } from "./resolve";

/** The router a toast was raised from; its window shows the toast and a tap navigates it. */
export type ToastRouter = { navigate(options: never): unknown };

/** A toast in the queue. */
export interface QueuedToast {
  id: string;
  toast: ResolvedToast;
  /** The router the toast was raised from, or undefined for one raised outside any app. */
  router?: ToastRouter | undefined;
}

export interface ToastQueue {
  /** Adds a toast, shown now when fewer than `maxVisible` are, else after; returns its id. */
  show(toast: ResolvedToast, maxVisible: number, router?: ToastRouter): string;
  dismiss(id: string): void;
  /** The toasts on screen, oldest first. */
  visible: () => readonly QueuedToast[];
  subscribe: (listener: () => void) => () => void;
  /** The visible toasts as a store, for `useSelector` from `flyck/store`. */
  readonly store: Readable<readonly QueuedToast[]>;
}

/**
 * The toasts on screen and those waiting. A toast's duration counts from when it shows, and
 * `onShow` hears each one as it does.
 */
export function createToastQueue(options: { onShow?: (entry: QueuedToast) => void } = {}): ToastQueue {
  const store = createStore<readonly QueuedToast[]>([]);
  const waiting: { entry: QueuedToast; maxVisible: number }[] = [];
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  let counter = 0;
  let visible: readonly QueuedToast[] = [];
  const notify = () => store.setState(() => visible);

  const reveal = (entry: QueuedToast) => {
    visible = [...visible, entry];
    const { duration } = entry.toast;
    if (duration !== "infinite")
      timers.set(
        entry.id,
        setTimeout(() => queue.dismiss(entry.id), duration),
      );
    try {
      options.onShow?.(entry);
    } catch (error) {
      console.error("flyck: toast onShow listener failed.", error);
    }
  };

  const queue: ToastQueue = {
    show(toast, maxVisible, router) {
      const entry: QueuedToast = { id: `toast-${++counter}`, toast, ...(router === undefined ? {} : { router }) };
      if (visible.length < Math.max(1, maxVisible)) reveal(entry);
      else waiting.push({ entry, maxVisible });
      notify();
      return entry.id;
    },
    dismiss(id) {
      const waitingIndex = waiting.findIndex(({ entry }) => entry.id === id);
      if (waitingIndex !== -1) {
        waiting.splice(waitingIndex, 1);
        return;
      }
      if (!visible.some((entry) => entry.id === id)) return;
      clearTimeout(timers.get(id));
      timers.delete(id);
      visible = visible.filter((entry) => entry.id !== id);
      while (waiting.length > 0 && visible.length < Math.max(1, waiting[0]!.maxVisible)) reveal(waiting.shift()!.entry);
      notify();
    },
    visible: () => visible,
    subscribe(listener) {
      const subscription = store.subscribe(() => listener());
      return () => subscription.unsubscribe();
    },
    store,
  };
  return queue;
}
