import { createContext, useContext, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useAccessibility, type Focusable } from "flyck/kit";
import { View, useRootContext, useSafeAreaInsets, type ViewProps } from "nitro-ui-renderer";
import { useWindowFolds } from "./windowPosture";

/**
 * How a foldable is held. `book` has a vertical hinge between left and right halves; `tabletop` a
 * horizontal one between top and bottom. Both also cover dual screens laid flat with a separating
 * hinge. `flat` is every other window.
 */
export type WindowPostureKind = "flat" | "book" | "tabletop";

/** The hinge in this root's safe area, in points. */
export interface AdaptiveHinge {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AdaptiveLayout {
  width: number;
  height: number;
  landscape: boolean;
  /** Whether two panes fit side by side, or a hinge splits the window into two. */
  expanded: boolean;
  /** The window's posture on Android foldables; always `flat` on iOS. */
  posture: WindowPostureKind;
  /** The hinge that splits the window in `book` and `tabletop`; undefined when `flat`. */
  hinge?: AdaptiveHinge;
  /** The user's font scale, at least 1, that pane widths are multiplied by. */
  fontScale: number;
}

// A rail or sidebar occupies the leading edge of the root's safe area.
export const NavigationInset = createContext(0);

/** Usable points in this root, with enough room for two scaled panes. */
export function useAdaptiveLayout(minPaneWidth = 320): AdaptiveLayout {
  const root = useRootContext();
  const insets = useSafeAreaInsets();
  const { fontScale } = useAccessibility();
  const [size, setSize] = useState<{ width: number; height: number }>(() => root.view.getFrame());
  useLayoutEffect(() => {
    const subscription = root.addOnSizeChangedListener(setSize);
    setSize(root.view.getFrame());
    return () => subscription.remove();
  }, [root]);
  const folds = useWindowFolds();
  const leading = insets.left + useContext(NavigationInset);
  const width = Math.max(0, size.width - leading - insets.right);
  const height = Math.max(0, size.height - insets.top - insets.bottom);
  const scale = Math.max(1, fontScale);
  // Only a fold the user can see splits the layout: half opened, or a hinge with a gap.
  const fold = folds.find((candidate) => {
    if (candidate.state !== "halfOpened" && !candidate.separating) return false;
    // Ignore a stale hinge outside this root while the activity and window resize.
    return candidate.orientation === "vertical"
      ? candidate.x > leading && candidate.x + candidate.width < leading + width
      : candidate.y > insets.top && candidate.y + candidate.height < insets.top + height;
  });
  const posture: WindowPostureKind =
    fold === undefined ? "flat" : fold.orientation === "vertical" ? "book" : "tabletop";
  const hinge =
    fold === undefined
      ? undefined
      : { x: fold.x - leading, y: fold.y - insets.top, width: fold.width, height: fold.height };
  const fits = width >= 2 * minPaneWidth * scale;
  return {
    width,
    height,
    landscape: width > height,
    expanded: fits || posture !== "flat",
    posture,
    hinge,
    fontScale: scale,
  };
}

type Pane = "primary" | "detail";
export interface AdaptivePanesProps extends Omit<ViewProps, "children"> {
  primary: ReactNode;
  detail: ReactNode;
  active: Pane;
  minPaneWidth?: number;
  /** Track focus via the fields' focus and blur callbacks. */
  focused?: Pane;
  focusTargets?: Partial<Record<Pane, { readonly current: Focusable | null }>>;
  /**
   * Keeps the inactive pane mounted, collapsed and untouchable, in compact windows, so its state
   * (scroll position, a half-typed field) survives a resize or a fold. Off by default.
   */
  keepMounted?: boolean;
}

/** A full-window pair. Only mount the active pane in compact windows. */
export function AdaptivePanes({
  primary,
  detail,
  active,
  focused,
  focusTargets,
  minPaneWidth,
  keepMounted,
  layout,
  ...props
}: AdaptivePanesProps) {
  const { expanded, posture, hinge } = useAdaptiveLayout(minPaneWidth);
  const previous = useRef({ expanded, active, focused });
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = { expanded, active, focused };
    if (!expanded && (before.expanded || before.active !== active) && before.focused && before.focused !== active) {
      focusTargets?.[active]?.current?.focus();
    }
  });
  const pane = { flex: 1, minWidth: 0, minHeight: 0 };
  // Each pane takes one side of the hinge, and the hinge's own width or height stays empty.
  const split = expanded && hinge !== undefined;
  const direction = split && posture === "tabletop" ? "column" : "row";
  const first = !split
    ? pane
    : direction === "row"
      ? { flexGrow: 0, flexShrink: 0, width: Math.max(0, hinge.x), minWidth: 0 }
      : { flexGrow: 0, flexShrink: 0, height: Math.max(0, hinge.y), minHeight: 0 };
  const gap = !split ? undefined : direction === "row" ? hinge.width : hinge.height;
  const collapsed = { position: "absolute", width: 0, height: 0, overflow: "hidden" } as const;
  const render = (which: Pane, content: ReactNode, size: ViewProps["layout"]) => {
    const shown = expanded || active === which;
    if (!shown && !keepMounted) return null;
    return (
      <View key={which} layout={shown ? size : collapsed} isUserInteractionEnabled={shown}>
        {content}
      </View>
    );
  };
  return (
    <View
      {...props}
      layout={{ flexGrow: 1, ...layout, flexDirection: direction, ...(gap === undefined ? {} : { gap }) }}
    >
      {render("primary", primary, first)}
      {render("detail", detail, pane)}
    </View>
  );
}
