import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { createToastQueue } from "./queue";
import { resolveToast } from "./resolve";

const toast = (title: string, duration: number | "infinite" = 4000) => resolveToast({ call: { title, duration } });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("createToastQueue", () => {
  it("shows at most maxVisible toasts; a fourth waits until one is dismissed", () => {
    const queue = createToastQueue();
    const ids = ["a", "b", "c", "d"].map((title) => queue.show(toast(title, "infinite"), 3));
    expect(queue.visible().map((entry) => entry.toast.title)).toEqual(["a", "b", "c"]);
    queue.dismiss(ids[1]!);
    expect(queue.visible().map((entry) => entry.toast.title)).toEqual(["a", "c", "d"]);
  });

  it("dismisses a toast after its duration, counted from when it shows", () => {
    const queue = createToastQueue();
    queue.show(toast("first", 1000), 1);
    queue.show(toast("second", 1000), 1);
    vi.advanceTimersByTime(999);
    expect(queue.visible().map((entry) => entry.toast.title)).toEqual(["first"]);
    vi.advanceTimersByTime(1);
    expect(queue.visible().map((entry) => entry.toast.title)).toEqual(["second"]);
    vi.advanceTimersByTime(1000);
    expect(queue.visible()).toEqual([]);
  });

  it("keeps an infinite toast until it is dismissed, and notifies subscribers of every change", () => {
    const queue = createToastQueue();
    const changes = vi.fn();
    queue.subscribe(changes);
    const id = queue.show(toast("stays", "infinite"), 3);
    vi.advanceTimersByTime(60_000);
    expect(queue.visible()).toHaveLength(1);
    queue.dismiss(id);
    expect(queue.visible()).toHaveLength(0);
    expect(changes).toHaveBeenCalledTimes(2);
    expect(queue.store.get()).toBe(queue.visible());
  });

  it("calls onShow once per toast as it becomes visible, waiting ones included", () => {
    const shown: string[] = [];
    const queue = createToastQueue({ onShow: (entry) => shown.push(entry.toast.title!) });
    const first = queue.show(toast("a", "infinite"), 1);
    queue.show(toast("b", "infinite"), 1);
    expect(shown).toEqual(["a"]);
    queue.dismiss(first);
    expect(shown).toEqual(["a", "b"]);
  });
});

it("publishes visible toasts and returns their ID when onShow throws", () => {
  const warn = vi.spyOn(console, "error").mockImplementation(() => {});
  const queue = createToastQueue({
    onShow: () => {
      throw new Error("listener");
    },
  });
  const seen: string[][] = [];
  queue.subscribe(() => seen.push(queue.store.get().map((entry) => entry.id)));
  const id = queue.show(toast("first", "infinite"), 1);
  expect(seen).toEqual([[id]]);
  expect(queue.store.get()).toEqual(queue.visible());
  warn.mockRestore();
});

it("publishes the next toast when a duration timer reveals it and onShow throws", () => {
  const warn = vi.spyOn(console, "error").mockImplementation(() => {});
  const queue = createToastQueue({
    onShow: (entry) => {
      if (entry.toast.title === "second") throw new Error("listener");
    },
  });
  queue.show(toast("first", 100), 1);
  const next = queue.show(toast("second", "infinite"), 1);
  const seen: string[][] = [];
  queue.subscribe(() => seen.push(queue.store.get().map((entry) => entry.id)));
  vi.advanceTimersByTime(100);
  expect(seen).toEqual([[next]]);
  expect(queue.store.get()).toEqual(queue.visible());
  warn.mockRestore();
});
