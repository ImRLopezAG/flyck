import { Motion } from "flyck/motion";
import { useAccessibility } from "flyck/kit";
import type { ViewProps } from "nitro-ui-renderer";
import { useState, useEffect } from "react";
import { useColors } from "./theme";

export type SkeletonProps = Pick<ViewProps, "layout" | "style">;

export function Skeleton({ layout, style }: SkeletonProps) {
  const { reduceMotion } = useAccessibility();
  const [dim, setDim] = useState(false);
  const colors = useColors();
  useEffect(() => {
    if (reduceMotion) return;
    const timer = setInterval(() => setDim((previous) => !previous), 1000);
    return () => clearInterval(timer);
  }, [reduceMotion]);
  return (
    <Motion.View
      isUserInteractionEnabled={false}
      layout={{ height: 16, ...layout }}
      style={{ background: colors.muted, cornerRadius: 8, ...style }}
      animate={{ opacity: !reduceMotion && dim ? 0.5 : 1 }}
      transition={{ duration: reduceMotion ? 0 : 1 }}
    />
  );
}
