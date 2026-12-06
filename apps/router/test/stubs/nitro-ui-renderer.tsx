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
  renderedViews.push(props as Record<string, unknown>);
  for (const recognizer of gestureRecognizers ?? []) {
    const list: Recognizer[] = recognizer instanceof TapGestureRecognizer ? renderedTaps : renderedPresses;
    if (!list.includes(recognizer)) list.push(recognizer);
  }
  return createElement("view", props as object, children);
}

/** Every View and Text rendered since a test last emptied the lists. */
export const renderedViews: Record<string, unknown>[] = [];
export const renderedTexts: Record<string, unknown>[] = [];

export function Text({ children, ...props }: { children?: ReactNode }) {
  renderedTexts.push(props as Record<string, unknown>);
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

export function useColorScheme() {
  return "light";
}

export function processColor(color: number | string) {
  return color;
}

// notifications-routing — begin
/** A pan recognizer; tests set `state` and `translation` and call `onPan` by hand. */
export class PanGestureRecognizer {
  state = 0;
  onPan: ((recognizer: PanGestureRecognizer) => void) | undefined;
  translationValue = { x: 0, y: 0 };
  translation() {
    return this.translationValue;
  }
}

export enum GestureRecognizerState {
  Possible,
  Began,
  Changed,
  Ended,
  Cancelled,
  Failed,
}

export enum AnimationCurve {
  Linear,
  EaseIn,
  EaseOut,
  EaseInOut,
}

export function useSafeAreaInsets() {
  return { top: 0, right: 0, bottom: 0, left: 0 };
}
// notifications-routing — end

// keyboard — begin
/** The keyboard; tests replace nitro-router's host instead. */
export const Keyboard = { dismiss: async () => {} };

export function useKeyboardInset() {
  return 0;
}

export function ScrollView({ children, ...props }: { children?: ReactNode }) {
  return createElement("scroll", props as object, children);
}
// keyboard — end

/** The colours given to `setDefaultTextColor`, newest last. */
export const defaultTextColors: unknown[] = [];

export function setDefaultTextColor(color: unknown) {
  defaultTextColors.push(color);
}

/** The sizes given to `setDefaultFontSize`, newest last. */
export const defaultFontSizes: number[] = [];

export function setDefaultFontSize(size: number) {
  defaultFontSizes.push(size);
}
