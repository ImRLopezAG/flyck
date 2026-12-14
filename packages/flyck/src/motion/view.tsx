import { View, type LinearGradientBackground, type ViewProps, type ViewRef } from "nitro-ui-renderer";
import { useInsertionEffect, useLayoutEffect, useRef, useState } from "react";
import { useAccessibility } from "../a11y/state";
import { enter, leave, markSensitive } from "./shared";
import { animateWithCompletion as start, apply, seconds, type MotionTarget, type Transition } from "./native";

export interface MotionViewProps extends Omit<ViewProps, "ref"> {
  /** Unique across the active window. Match a replacement in the same commit. */
  sharedId?: string;
  /** Set false on inactive retained screens. */
  sharedActive?: boolean;
  /** Prevent snapshotting this subtree, including through a shared ancestor. */
  sensitive?: boolean;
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
  sharedId,
  sharedActive = true,
  sensitive = false,
  initial,
  animate,
  exit,
  transition = {},
  present = true,
  onExitComplete,
  pressedStyle,
  ...props
}: MotionViewProps) {
  const { reduceMotion, screenReader } = useAccessibility();
  const ref = useRef<ViewRef>(null);
  const mounted = useRef(false);
  const complete = useRef(onExitComplete);
  const target = present ? animate : exit;
  const { duration, delay } = transition;
  const spring = transition.type === "spring";
  const curve = spring ? transition.dampingRatio : transition.ease;
  const marked = useRef(false);
  const activeId = present && sharedActive ? sharedId : undefined;
  const blocked = sensitive || reduceMotion || screenReader;
  const cancelShared = useRef<(() => void) | undefined>(undefined);
  // An update can make content private in the same commit that deactivates it.
  useInsertionEffect(() => {
    if (sensitive && ref.current && !marked.current) {
      markSensitive(ref.current, true);
      marked.current = true;
    }
  }, [sensitive]);
  useLayoutEffect(() => {
    if (ref.current && marked.current !== sensitive) {
      markSensitive(ref.current, sensitive);
      marked.current = sensitive;
    }
    if (blocked) cancelShared.current?.();
  }, [blocked, sensitive]);

  useLayoutEffect(() => {
    complete.current = onExitComplete;
  });

  useLayoutEffect(() => {
    const view = ref.current;
    if (!view) return;
    const first = !mounted.current;
    mounted.current = true;
    if (present) {
      if (reduceMotion || (first && !initial)) return apply(view, animate);
      if (first && initial) apply(view, initial);
      return start(view, animate, transition);
    }

    const time = seconds(duration, 0.2);
    if (!exit || reduceMotion || !time) return complete.current?.();
    return start(view, exit, transition, () => complete.current?.());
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

  useLayoutEffect(() => {
    const view = ref.current;
    if (!activeId || !view) return;
    const time = seconds(duration, 0.2);
    if (!blocked && time) cancelShared.current = enter(activeId, view, time);
    return () => {
      cancelShared.current?.();
      cancelShared.current = undefined;
      if (!marked.current) leave(activeId, view);
    };
    // Only an identity or presence change hands off a snapshot.
  }, [activeId]);

  return (
    <View
      {...props}
      ref={ref}
      pressedStyle={reduceMotion && pressedStyle ? { ...pressedStyle, scale: undefined, duration: 0 } : pressedStyle}
      isUserInteractionEnabled={present ? props.isUserInteractionEnabled : false}
    />
  );
}

export interface MotionGradientProps {
  from: LinearGradientBackground;
  to: LinearGradientBackground;
  active: boolean;
  transition?: Transition;
}

const fill = { position: "absolute", top: 0, left: 0, bottom: 0, right: 0 } as const;

/** A decorative background. Fade an opaque gradient over another without sampling stops in JS. */
function Gradient({ from, to, active, transition }: MotionGradientProps) {
  return (
    <View layout={fill} isUserInteractionEnabled={false} style={{ background: from }}>
      <MotionView
        layout={fill}
        style={{ background: to }}
        animate={{ opacity: active ? 1 : 0 }}
        transition={transition}
      />
    </View>
  );
}

export const Motion = { View: MotionView, Gradient };
