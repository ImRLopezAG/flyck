import { useCallback, useEffect, useState } from "react";
import { loadDevice, type DeviceModule } from "./native";

interface NativeClipboard {
  set(text: string): void;
  get(): Promise<string | undefined>;
  hasText(): boolean;
  onChange?: () => void;
}

const module: DeviceModule = { pkg: "@flyck/device/clipboard", name: "clipboard.Clipboard" };
const listeners = new Set<() => void>();

/** Starts the native change callback with the first listener and stops it with the last. */
function subscribe(listener: () => void): () => void {
  const native = loadDevice<NativeClipboard>(module);
  if (listeners.size === 0) {
    native.onChange = () => {
      // Changes to subscriptions during a notification apply to the next change.
      for (const each of Array.from(listeners)) each();
    };
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) native.onChange = undefined;
  };
}

/**
 * The system clipboard for text. Needs `@flyck/device/clipboard`.
 *
 * Reading is always an explicit `get()`: on iOS it shows the system paste prompt when the text came
 * from another app, and on Android it only works while the app is focused, resolving to `undefined`
 * otherwise. Android 13 and later show their own "copied" preview after `set`.
 */
export const clipboard = {
  /** Copies `text`. */
  set(text: string): void {
    loadDevice<NativeClipboard>(module).set(text);
  },
  /** The clipboard's text, or `undefined` when it holds none or the system refuses the read. */
  async get(): Promise<string | undefined> {
    return (await loadDevice<NativeClipboard>(module).get()) ?? undefined;
  },
  /** Whether the clipboard holds text, without reading it, so it never shows a paste prompt. */
  hasText(): boolean {
    return loadDevice<NativeClipboard>(module).hasText();
  },
};

export interface ClipboardState {
  /** Whether the clipboard holds text. Updated when it changes; the text itself is not read. */
  hasText: boolean;
  /** Copies `text`. */
  copy(text: string): void;
  /** Reads the clipboard's text, which can show the system paste prompt. */
  paste(): Promise<string | undefined>;
}

/**
 * The clipboard in a component. It tracks whether text is present, and reads it only when `paste`
 * is called, so rendering never triggers iOS's paste prompt.
 */
export function useClipboard(): ClipboardState {
  const [hasText, setHasText] = useState(() => clipboard.hasText());
  useEffect(() => {
    const refresh = () => setHasText(clipboard.hasText());
    refresh();
    return subscribe(refresh);
  }, []);
  const copy = useCallback((text: string) => clipboard.set(text), []);
  const paste = useCallback(() => clipboard.get(), []);
  return { hasText, copy, paste };
}
