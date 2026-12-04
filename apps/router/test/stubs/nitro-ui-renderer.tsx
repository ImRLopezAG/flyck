// Node stand-in for Nitro UI's renderer in unit tests: views render as plain elements
// whose props tests can inspect, and a gesture recognizer can be fired by hand.
import { createElement, type ReactNode } from "react";

export class TapGestureRecognizer {
  onTap: (() => void) | undefined;
}

/** A press recognizer; tests call `gestureRecognizerShouldBegin` to touch down on its view. */
export class LongPressGestureRecognizer {
  minimumPressDuration = 0.5;
  gestureRecognizerShouldBegin: (() => boolean) | undefined;
}

type Recognizer = TapGestureRecognizer | LongPressGestureRecognizer;

/** Every tap recognizer rendered so far, so tests can press a view. */
export const renderedTaps: TapGestureRecognizer[] = [];
/** Every press recognizer rendered so far, so tests can touch down on a view. */
export const renderedPresses: LongPressGestureRecognizer[] = [];

export function View({
  children,
  gestureRecognizers,
  ...props
}: {
  children?: ReactNode;
  gestureRecognizers?: Recognizer[];
}) {
  for (const recognizer of gestureRecognizers ?? []) {
    const list: Recognizer[] = recognizer instanceof TapGestureRecognizer ? renderedTaps : renderedPresses;
    if (!list.includes(recognizer)) list.push(recognizer);
  }
  return createElement("view", props as object, children);
}

export function Text({ children }: { children?: ReactNode }) {
  return createElement("text", null, children);
}

export function List({ children }: { children?: ReactNode }) {
  return createElement("list", null, children);
}

export const viewPropsSetters = {};

/** The props of every registered native view rendered so far, so tests can fire its callbacks. */
export const renderedNativeViews: { name: string; props: Record<string, unknown> }[] = [];

/** A registered native view renders as an element named after it and records its props. */
export function registerView(name: string) {
  const NativeView = (props: Record<string, unknown>) => {
    renderedNativeViews.push({ name, props });
    return createElement(name, null, props.children as ReactNode);
  };
  NativeView.displayName = name;
  return NativeView;
}

/** Unit tests see the light scheme. */
export function useColorScheme() {
  return "light";
}

/** Numbers are already 0xRRGGBBAA; strings stay as they are. */
export function processColor(color: number | string) {
  return color;
}
