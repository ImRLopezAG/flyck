import { View, type ViewProps, type ViewRef } from "nitro-ui-renderer";
import { useLayoutEffect, useRef, useState } from "react";
import { useAccessibility } from "../a11y/state";
import { animate as start, apply, seconds, type MotionTarget, type Transition } from "./native";

export interface MotionViewProps extends Omit<ViewProps, "ref"> {
  initial?: MotionTarget | false;
  animate: MotionTarget;
  exit?: MotionTarget;
  transition?: Transition;
  /** Keep the component mounted and toggle this flag to run exit. */
  present?: boolean;
  onExitComplete?: () => void;
}

function MotionView(props: MotionViewProps) {
  const present = props.present ?? true;
  const [retained, setRetained] = useState(present);
  if (present && !retained) setRetained(true);
  if (!present && !retained) return null;
  return (
    <MountedView
      {...props}
      onExitComplete={() => {
        setRetained(false);
        props.onExitComplete?.();
      }}
    />
  );
}

function MountedView({
  initial,
  animate,
  exit,
  transition = {},
  present = true,
  onExitComplete,
  ...props
}: MotionViewProps) {
  const { reduceMotion } = useAccessibility();
  const ref = useRef<ViewRef>(null);
  const mounted = useRef(false);
  const complete = useRef(onExitComplete);
  const target = present ? animate : exit;
  const { duration, delay } = transition;
  const spring = transition.type === "spring";
  const curve = spring ? transition.dampingRatio : transition.ease;
  useLayoutEffect(() => {
    complete.current = onExitComplete;
  });

  useLayoutEffect(() => {
    const view = ref.current;
    if (!view) return;
    const first = !mounted.current;
    mounted.current = true;
    if (first && present && initial && !reduceMotion) apply(view, initial);
    if (target && (reduceMotion || (first && !initial))) apply(view, target);
    else if (target && present) return start(view, target, transition);

    if (!present) {
      const remove = () => {
        complete.current?.();
      };
      const time = seconds(duration, 0.2);
      if (!target || reduceMotion || !time) return remove();
      const cancel = start(view, target, transition);
      // NitroUI 0.6 exposes no completion event. Bound retention, including spring exits.
      const timer = setTimeout(remove, (time + seconds(delay, 0)) * 1000);
      return () => {
        clearTimeout(timer);
        cancel();
      };
    }
    // Compare values, so new object literals and streaming children never replay a transition.
  }, [
    present,
    reduceMotion,
    duration,
    delay,
    spring,
    curve,
    !!target,
    target?.opacity,
    target?.x,
    target?.y,
    target?.scale,
    target?.scaleX,
    target?.scaleY,
    target?.rotate,
    target?.cornerRadius,
    target?.backgroundColor,
    target?.borderColor,
  ]);

  return <View {...props} ref={ref} isUserInteractionEnabled={present ? props.isUserInteractionEnabled : false} />;
}

export const Motion = { View: MotionView };
