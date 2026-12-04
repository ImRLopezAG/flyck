// Node stand-in for Nitro UI's renderer in unit tests: views render as plain elements
// whose props tests can inspect, and a tap recognizer can be fired by hand.
import { createElement, type ReactNode } from "react";

export class TapGestureRecognizer {
  onTap: (() => void) | undefined;
}

/** Every tap recognizer rendered so far, so tests can press a view. */
export const renderedTaps: TapGestureRecognizer[] = [];

export function View({
  children,
  gestureRecognizers,
  ...props
}: {
  children?: ReactNode;
  gestureRecognizers?: TapGestureRecognizer[];
}) {
  for (const recognizer of gestureRecognizers ?? [])
    if (!renderedTaps.includes(recognizer)) renderedTaps.push(recognizer);
  return createElement("view", props as object, children);
}

export function Text({ children }: { children?: ReactNode }) {
  return createElement("text", null, children);
}
