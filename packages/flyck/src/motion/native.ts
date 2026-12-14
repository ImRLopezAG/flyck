import { getAccessibility } from "../a11y/state";
import { AnimationCurve, processColor, type ColorValue, type ViewRef } from "nitro-ui-renderer";

export interface MotionTarget {
  opacity?: number;
  x?: number;
  y?: number;
  scale?: number;
  scaleX?: number;
  scaleY?: number;
  rotate?: number;
  cornerRadius?: number;
  /** Packed 0xRRGGBBAA or a renderer color string. */
  backgroundColor?: ColorValue;
  borderColor?: ColorValue;
}

/** Duration and delay in seconds, as in NitroUI. */
export type Transition = { duration?: number; delay?: number } & (
  | { type?: "timing"; ease?: "linear" | "easeIn" | "easeOut" | "easeInOut" }
  | { type: "spring"; dampingRatio?: number }
);

export const motionPresets = {
  fade: { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.14 } },
  reveal: {
    initial: { opacity: 0, y: 8 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: 8 },
    transition: { duration: 0.2 },
  },
  pop: {
    initial: { opacity: 0, scale: 0.96 },
    animate: { opacity: 1, scale: 1 },
    exit: { opacity: 0, scale: 0.96 },
    transition: { type: "spring", duration: 0.26, dampingRatio: 0.9 },
  },
} as const;

export function stagger(index: number, interval = 0.04): number {
  return Math.max(0, index * interval);
}

type Frame = ReturnType<ViewRef["getFrameInWindow"]>;

/** Start a destination view over a previous rectangle in the same coordinate system. */
export function invertLayout(from: Frame, to: Frame): MotionTarget {
  if (Math.min(from.width, from.height, to.width, to.height) <= 0) return {};
  return {
    x: from.x - to.x + (from.width - to.width) / 2,
    y: from.y - to.y + (from.height - to.height) / 2,
    scaleX: from.width / to.width,
    scaleY: from.height / to.height,
  };
}

export function apply(view: ViewRef, target: MotionTarget) {
  const { opacity, x, y, scale, scaleX, scaleY, rotate, cornerRadius, backgroundColor, borderColor } = target;
  if (opacity !== undefined) view.opacity = opacity;
  if (x !== undefined || y !== undefined) view.setTranslation(x ?? 0, y ?? 0, 0);
  if (scale !== undefined || scaleX !== undefined || scaleY !== undefined)
    view.setScale(scaleX ?? scale ?? 1, scaleY ?? scale ?? 1, 1);
  if (rotate !== undefined) view.setRotation(rotate);
  if (cornerRadius !== undefined) view.cornerRadius = cornerRadius;
  if (backgroundColor !== undefined) view.setBackgroundColor(processColor(backgroundColor));
  if (borderColor !== undefined) view.setBorderColor(processColor(borderColor));
}

const curves = {
  linear: AnimationCurve.Linear,
  easeIn: AnimationCurve.EaseIn,
  easeOut: AnimationCurve.EaseOut,
  easeInOut: AnimationCurve.EaseInOut,
};

export function seconds(value: number | undefined, fallback: number) {
  return value !== undefined && Number.isFinite(value) ? Math.max(0, value) : fallback;
}

/** Start one native transaction and return an idempotent cancellation function. */
export function animate(view: ViewRef, target: MotionTarget, transition: Transition = {}) {
  return animateWithCompletion(view, target, transition);
}

export function animateWithCompletion(
  view: ViewRef,
  target: MotionTarget,
  transition: Transition,
  complete?: () => void,
) {
  const duration = seconds(transition.duration, 0.2);
  if (getAccessibility().reduceMotion || duration === 0) {
    apply(view, target);
    complete?.();
    return () => {};
  }
  let cancelled = false;
  const write = () => {
    if (!cancelled) apply(view, target);
  };
  const animator =
    transition.type === "spring"
      ? view.animateSpring(duration, Math.min(1, Math.max(0.01, seconds(transition.dampingRatio, 0.85))), write)
      : view.animate(duration, curves[transition.ease ?? "easeOut"], write);
  const delay = seconds(transition.delay, 0);
  let timer: ReturnType<typeof setTimeout> | undefined;
  if (complete) {
    let finished = false;
    const end = () => {
      if (cancelled || finished) return;
      finished = true;
      complete();
    };
    // Older NitroUI hosts expose only start/stop.
    if (typeof animator.onEnd === "function") animator.onEnd(end);
    else timer = setTimeout(end, (delay + duration) * 1000);
  }
  animator.startAnimation(delay);
  return () => {
    if (cancelled) return;
    cancelled = true;
    if (timer !== undefined) clearTimeout(timer);
    animator.stopAnimation(true);
  };
}

/** After layout, move an untransformed destination from a saved window frame to its new bounds. */
export function animateLayout(view: ViewRef, from: Frame, transition?: Transition) {
  if (getAccessibility().reduceMotion) return () => {};
  const initial = invertLayout(from, view.getFrameInWindow());
  if (initial.x === undefined) return () => {};
  apply(view, initial);
  return animate(view, { x: 0, y: 0, scale: 1 }, transition);
}
