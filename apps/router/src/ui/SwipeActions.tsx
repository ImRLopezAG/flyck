import { processColor, type SharedViewProps } from "nitro-ui-renderer";
import { useMemo, useRef, useState, type ReactNode } from "react";

/** How long a deleted row takes to close its gap. */
const COLLAPSE_MS = 220;
import { NativeSwipeActions, useControlTint } from "./base/controls";
import { iconName, type PlatformIcon } from "./Icon";

/** One action revealed by swiping a row. */
export interface SwipeAction {
  title: string;
  /** An SF Symbol name on iOS and a drawable name on Android, or one per platform. */
  icon?: string | PlatformIcon;
  /** Shown in the platform's destructive colour: red on iOS, Material's error container on Android. */
  destructive?: boolean;
  /** The action's background; the theme's primary on iOS and Material's secondary container on Android by default. */
  color?: string;
  onPress: () => void;
}

/** Props for {@link SwipeActions}. */
export interface SwipeActionsProps extends SharedViewProps {
  /** Revealed by swiping from the trailing edge, as Delete is in Mail and Notes. */
  trailing?: readonly SwipeAction[];
  /** Revealed by swiping from the leading edge, as Mark as Read is in Mail. */
  leading?: readonly SwipeAction[];
  /** Whether swiping across the row runs its first action; defaults to true. */
  fullSwipe?: boolean;
  children?: ReactNode;
}

const nativeActions = (actions: readonly SwipeAction[] | undefined) =>
  (actions ?? []).map((action) => ({
    title: action.title,
    icon: iconName(action.icon),
    destructive: action.destructive,
    color: action.color === undefined ? -1 : processColor(action.color),
  }));

/**
 * A row whose children slide aside on a horizontal swipe. On iOS the actions show as buttons
 * behind the row and a full swipe runs the first; on Android the row follows the finger over the
 * first action's colour and runs it past half the row, as Gmail does. Every action is also a
 * VoiceOver and TalkBack action on the row.
 */
export function SwipeActions(props: SwipeActionsProps): ReactNode {
  const { trailing, leading, fullSwipe, children, ...view } = props;
  const tintColor = useControlTint();
  const latest = useRef({ trailing, leading });
  latest.current = { trailing, leading };
  const shownTrailing = useMemo(() => nativeActions(trailing), [trailing]);
  const shownLeading = useMemo(() => nativeActions(leading), [leading]);
  const row = useRef<{ getFrame(): { height: number } } | null>(null);
  const [height, setHeight] = useState<number | undefined>(undefined);
  /**
   * A destructive action closes the row's gap before it runs, as native lists collapse a deleted
   * row while the rows below slide up, so the list never jumps in one frame.
   */
  const run = (action: SwipeAction | undefined) => {
    if (action === undefined) return;
    if (action.destructive !== true) return action.onPress();
    const from = row.current?.getFrame().height ?? 0;
    if (from <= 0) return action.onPress();
    const start = Date.now();
    const step = () => {
      const t = Math.min(1, (Date.now() - start) / COLLAPSE_MS);
      // Ease out, as UIKit's and Material's list removals do.
      setHeight(from * (1 - (1 - (1 - t) ** 3)));
      if (t < 1) setTimeout(step, 16);
      else {
        action.onPress();
        // A row the app keeps, because it asked to confirm or the change was refused, opens again.
        setTimeout(() => {
          const back = Date.now();
          const grow = () => {
            const u = Math.min(1, (Date.now() - back) / COLLAPSE_MS);
            if (u < 1) {
              setHeight(from * (1 - (1 - u) ** 3));
              setTimeout(grow, 16);
            } else setHeight(undefined);
          };
          grow();
        }, 300);
      }
    };
    step();
  };
  const layout = (view as { layout?: object }).layout;
  return (
    <NativeSwipeActions
      tintColor={tintColor}
      {...view}
      ref={row as never}
      {...(height === undefined ? {} : { layout: { ...layout, height, overflow: "hidden" as const } })}
      trailing={shownTrailing}
      leading={shownLeading}
      fullSwipe={fullSwipe !== false}
      onAction={(edge, index) => run(latest.current[edge === "leading" ? "leading" : "trailing"]?.[index])}
    >
      {children}
    </NativeSwipeActions>
  );
}
