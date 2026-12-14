import type { ReactNode } from "react";
import { Motion, motionPresets } from "flyck/motion";
import { haptics } from "flyck/device";

export function feedback(event: "select" | "success" | "error") {
  try {
    if (event === "select") haptics.selection();
    else haptics.notify(event);
  } catch {
    // Optional device module. Feedback must never block a control.
  }
}

export function Entrance({ preset, children }: { preset: "reveal" | "fade"; children: ReactNode }) {
  return (
    <Motion.View {...motionPresets[preset]} layout={{ flex: 1 }}>
      {children}
    </Motion.View>
  );
}
