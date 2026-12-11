// Node stand-in for Nitro UI's renderer: views render as plain elements, and tests drive the
// colour scheme, root size, safe area and press gestures by hand.
import { createElement, type ReactNode } from "react";

type Listener<T> = (value: T) => void;
function emitter<T>(initial: T) {
  let value = initial;
  const listeners = new Set<Listener<T>>();
  return {
    get: () => value,
    set(next: T) {
      value = next;
      for (const listener of listeners) listener(next);
    },
    add(listener: Listener<T>) {
      listeners.add(listener);
      return { remove: () => listeners.delete(listener) };
    },
  };
}

export const colorScheme = emitter<"light" | "dark">("light");
export const Appearance = {
  getColorScheme: () => colorScheme.get(),
  addOnColorSchemeChangedListener: (listener: Listener<"light" | "dark">) => colorScheme.add(listener),
};

export const rootSize = emitter({ width: 390, height: 844 });
export const safeArea = emitter({ top: 47, right: 0, bottom: 34, left: 0 });
const controller = {
  view: {
    getFrame: () => ({ x: 0, y: 0, ...rootSize.get() }),
    get safeAreaInsets() {
      return safeArea.get();
    },
  },
  addOnSizeChangedListener: (listener: Listener<{ width: number; height: number }>) => rootSize.add(listener),
  addOnSafeAreaInsetsChangedListener: (listener: Listener<unknown>) => safeArea.add(listener),
};
export const useRootContext = () => controller;

export enum AnimationCurve {
  Linear,
  EaseIn,
  EaseOut,
  EaseInOut,
}
export enum GestureRecognizerState {
  Possible,
  Began,
  Changed,
  Ended,
  Cancelled,
  Failed,
}

export class LongPressGestureRecognizer {
  minimumPressDuration = 0.5;
  state = GestureRecognizerState.Possible;
  onLongPress: ((recognizer: LongPressGestureRecognizer) => void) | undefined;
  /** Test helper: moves the gesture to `state` and notifies. */
  fire(state: GestureRecognizerState) {
    this.state = state;
    this.onLongPress?.(this);
  }
}

export const processColor = (color: number | string) => color;

/** What a native view records: every imperative call, so tests can assert animations. */
export class FakeView {
  calls: { method: string; args: unknown[]; animated: boolean }[] = [];
  private animating = false;
  private record(method: string, args: unknown[]) {
    this.calls.push({ method, args, animated: this.animating });
  }
  set opacity(value: number) {
    this.record("opacity", [value]);
  }
  set cornerRadius(value: number) {
    this.record("cornerRadius", [value]);
  }
  set color(value: number) {
    this.record("color", [value]);
  }
  afterUpdate() {
    this.record("afterUpdate", []);
  }
  setBackgroundColor(color?: number) {
    this.record("setBackgroundColor", [color]);
  }
  setBorderColor(color?: number) {
    this.record("setBorderColor", [color]);
  }
  setScale(x: number, y: number, z: number) {
    this.record("setScale", [x, y, z]);
  }
  setTranslation(x: number, y: number, z: number) {
    this.record("setTranslation", [x, y, z]);
  }
  setRotation(degrees: number) {
    this.record("setRotation", [degrees]);
  }
  animate(duration: number, curve: AnimationCurve, animations: () => void) {
    this.record("animate", [duration, curve]);
    return {
      startAnimation: () => {
        this.animating = true;
        animations();
        this.animating = false;
      },
    };
  }
}
export type ViewRef = FakeView;

/** Every render of a stub view, so tests can count re-renders. */
export const renders: { name: string; props: Record<string, unknown> }[] = [];

function host(name: string) {
  const Component = ({
    ref,
    children,
    ...props
  }: Record<string, unknown> & { ref?: unknown; children?: ReactNode }) => {
    renders.push({ name, props });
    if (typeof ref === "function") ref(viewFor(props));
    return createElement(name, null, children);
  };
  Component.displayName = name;
  return Component;
}

/** Views are keyed by their testID prop so tests can find the native view an element drives. */
export const viewsById = new Map<string, FakeView>();
function viewFor(props: Record<string, unknown>) {
  const id = props.testID as string | undefined;
  if (id === undefined) return new FakeView();
  let view = viewsById.get(id);
  if (view === undefined) viewsById.set(id, (view = new FakeView()));
  return view;
}

export const View = host("View");
export const Text = host("Text");
export const TextInput = host("TextInput");
export const Image = host("Image");
export const ScrollView = host("ScrollView");
