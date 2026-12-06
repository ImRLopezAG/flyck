import { useRef, useState } from "react";

/** How long a deleted row takes to close its gap. */
const COLLAPSE_MS = 220;

/**
 * Closes a row's gap before a destructive action runs, as native lists collapse a deleted row
 * while the rows below slide up, so the list never jumps in one frame. A row the app keeps,
 * because it asked to confirm or the change was refused, opens again.
 *
 * It animates from JavaScript a frame at a time; a native removal animation in the list itself
 * would cover every way a row goes away.
 */
export function useRowCollapse() {
  const row = useRef<{ getFrame(): { height: number } } | null>(null);
  const [height, setHeight] = useState<number | undefined>(undefined);
  const full = useRef(0);
  const collapse = (then: () => void) => {
    const from = row.current?.getFrame().height ?? 0;
    if (from <= 0) return then();
    full.current = from;
    const tween = (done: () => void, size: (t: number) => number) => {
      const start = Date.now();
      const step = () => {
        const t = Math.min(1, (Date.now() - start) / COLLAPSE_MS);
        setHeight(size(t));
        if (t < 1) setTimeout(step, 16);
        else done();
      };
      step();
    };
    tween(
      () => {
        then();
        setTimeout(
          () =>
            tween(
              () => setHeight(undefined),
              (t) => from * (1 - (1 - t) ** 3),
            ),
          300,
        );
      },
      // Ease out, as UIKit's and Material's list removals do.
      (t) => from * (1 - t) ** 3,
    );
  };
  /** Layout that holds the row at the collapsing height while it animates. */
  const layoutOf = (layout: object | undefined, style?: object) =>
    height === undefined
      ? {}
      : {
          layout: { ...layout, height, overflow: "hidden" as const },
          // The row's content fades out over the first half, so nothing overprints the row below.
          style: { ...style, opacity: Math.max(0, (height / full.current) * 2 - 1) },
        };
  return { row, collapse, layoutOf };
}
