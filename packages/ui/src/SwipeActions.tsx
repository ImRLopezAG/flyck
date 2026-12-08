import { processColor, type SharedViewProps } from "nitro-ui-renderer";
import { useRef, type ReactNode, type Ref } from "react";
import { useRowCollapse } from "./rowCollapse";
import { useMergedRef, useStableCallback, useStructural } from "./base/controlled";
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
  // Keyed on the actions' contents: an inline array is new every render.
  const shownTrailing = useStructural(nativeActions(trailing));
  const shownLeading = useStructural(nativeActions(leading));
  const { row, collapse, layoutOf } = useRowCollapse();
  const run = (action: SwipeAction | undefined) => {
    if (action === undefined) return;
    if (action.destructive === true) collapse(action.onPress);
    else action.onPress();
  };
  const onAction = useStableCallback((edge: string, index: number) =>
    run(latest.current[edge === "leading" ? "leading" : "trailing"]?.[index]),
  );
  // The app's own ref still gets the native view.
  const ref = useMergedRef((view as { ref?: Ref<unknown> }).ref, row as Ref<unknown>);
  const layout = (view as { layout?: object }).layout;
  return (
    <NativeSwipeActions
      tintColor={tintColor}
      {...view}
      ref={ref as never}
      {...layoutOf(layout, (view as { style?: object }).style)}
      trailing={shownTrailing}
      leading={shownLeading}
      fullSwipe={fullSwipe !== false}
      onAction={onAction}
    >
      {children}
    </NativeSwipeActions>
  );
}
