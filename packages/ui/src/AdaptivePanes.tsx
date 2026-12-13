import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useAccessibility, type Focusable } from "flyck/kit";
import { View, useRootContext, useSafeAreaInsets, type ViewProps } from "nitro-ui-renderer";

export interface AdaptiveLayout {
  width: number;
  height: number;
  landscape: boolean;
  expanded: boolean;
}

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
  const width = Math.max(0, size.width - insets.left - insets.right);
  const height = Math.max(0, size.height - insets.top - insets.bottom);
  return { width, height, landscape: width > height, expanded: width >= 2 * minPaneWidth * Math.max(1, fontScale) };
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
}

/** A full-window pair. Only mount the active pane in compact windows. */
export function AdaptivePanes({
  primary,
  detail,
  active,
  focused,
  focusTargets,
  minPaneWidth,
  layout,
  ...props
}: AdaptivePanesProps) {
  const { expanded } = useAdaptiveLayout(minPaneWidth);
  const previous = useRef({ expanded, active, focused });
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = { expanded, active, focused };
    if (!expanded && (before.expanded || before.active !== active) && before.focused && before.focused !== active) {
      focusTargets?.[active]?.current?.focus();
    }
  });
  const pane = { flexGrow: 1, flexBasis: 0, minWidth: 0 };
  return (
    <View {...props} layout={{ flexGrow: 1, ...layout, flexDirection: "row" }}>
      {(expanded || active === "primary") && (
        <View key="primary" layout={pane}>
          {primary}
        </View>
      )}
      {(expanded || active === "detail") && (
        <View key="detail" layout={pane}>
          {detail}
        </View>
      )}
    </View>
  );
}
