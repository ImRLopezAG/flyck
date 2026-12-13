import { useLayoutEffect, useRef, useState } from "react";
import { useAccessibility } from "flyck/kit";
import {
  GestureRecognizerState as State,
  PanGestureRecognizer,
  View,
  type Animator,
  type ViewProps,
  type ViewRef,
} from "nitro-ui-renderer";

export interface SnapViewProps extends Omit<ViewProps, "gestureRecognizers" | "ref" | "translateX"> {
  /** Horizontal travel in points. */
  distance: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** A controlled slide with a velocity-projected release. Supply buttons for non-drag access. */
export function SnapView({ distance, open, onOpenChange, ...props }: SnapViewProps) {
  if (!Number.isFinite(distance) || distance <= 0) throw new RangeError("SnapView needs a positive finite distance");
  const { reduceMotion, screenReader } = useAccessibility();
  const ref = useRef<ViewRef>(null);
  const [gestures, setGestures] = useState<PanGestureRecognizer[]>([]);
  const latest = useRef({ distance, open, onOpenChange, reduceMotion });
  const animator = useRef<Animator | undefined>(undefined);
  const origin = useRef<number | undefined>(undefined);

  function interrupt() {
    animator.current?.stopAnimation(true);
    animator.current = undefined;
  }

  function settle(immediate = false) {
    interrupt();
    const view = ref.current;
    if (!view) return;
    const options = latest.current;
    const target = options.open ? options.distance : 0;
    const apply = () => view.setTranslation(target, 0, 0);
    if (immediate || options.reduceMotion || view.translation.x === target) return apply();
    animator.current = view.animateSpring(0.28, 0.9, apply);
    animator.current.startAnimation();
  }

  useLayoutEffect(() => {
    latest.current = { distance, open, onOpenChange, reduceMotion };
  });
  useLayoutEffect(() => {
    origin.current = undefined;
    settle(true);
    return interrupt;
  }, [distance, screenReader]);
  useLayoutEffect(() => {
    origin.current = undefined;
    settle();
  }, [open, reduceMotion]);
  useLayoutEffect(() => {
    if (screenReader) {
      setGestures([]);
      return;
    }
    const pan = new PanGestureRecognizer();
    pan.maximumNumberOfTouches = 1;
    pan.gestureRecognizerShouldBegin = (gesture, view) => {
      const { x, y } = gesture.velocity(view);
      return Math.abs(x) > Math.abs(y);
    };
    pan.onPan = (gesture, view) => {
      const parent = view.parent ?? view;
      if (gesture.state === State.Began) {
        // UIKit writes the destination to the model as soon as a spring starts.
        // Read the visible position before stopping it so a re-grab does not jump.
        origin.current =
          animator.current && view.parent
            ? view.getFrameInWindow().x - parent.getFrameInWindow().x - view.getFrame().x
            : view.translation.x;
        interrupt();
      }
      if (origin.current === undefined) return;
      const options = latest.current;
      if (gesture.state === State.Cancelled || gesture.state === State.Failed) {
        origin.current = undefined;
        settle();
        return;
      }
      const x = Math.min(options.distance, Math.max(0, origin.current + gesture.translation(parent).x));
      view.setTranslation(x, 0, 0);
      if (gesture.state === State.Ended) {
        origin.current = undefined;
        const next = x + gesture.velocity(parent).x * 0.15 >= options.distance / 2;
        settle();
        if (next !== options.open) options.onOpenChange(next);
      }
    };
    setGestures([pan]);
    return () => pan.dispose();
  }, [screenReader]);
  return <View {...props} ref={ref} gestureRecognizers={gestures} />;
}
