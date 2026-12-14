import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useAccessibility } from "flyck/kit";
import { haptics } from "flyck/device";
import { AnimationCurve, View, type ViewRef } from "nitro-ui-renderer";

export function feedback(event: "select" | "success" | "error") {
  try {
    if (event === "select") haptics.selection();
    else haptics.notify(event);
  } catch {
    // Optional device module. Feedback must never block a control.
  }
}

const motion = {
  reveal: { duration: 0.2, distance: 8 },
  fade: { duration: 0.14, distance: 0 },
};

export function Entrance({ preset, children }: { preset: keyof typeof motion; children: ReactNode }) {
  const ref = useRef<ViewRef>(null);
  const { reduceMotion } = useAccessibility();
  useLayoutEffect(() => {
    const view = ref.current;
    if (!view || reduceMotion) return;
    const { duration, distance } = motion[preset];
    view.opacity = 0;
    view.setTranslation(0, distance, 0);
    view
      .animate(duration, AnimationCurve.EaseOut, () => {
        view.opacity = 1;
        view.setTranslation(0, 0, 0);
      })
      .startAnimation();
  }, [preset, reduceMotion]);
  return (
    <View ref={ref} layout={{ flex: 1 }}>
      {children}
    </View>
  );
}
