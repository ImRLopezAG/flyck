import { View, type SharedViewProps, type ViewRef } from "nitro-ui-renderer";
import { useCallback, useLayoutEffect, useRef, type ReactNode, type Ref } from "react";
import { accessibilityHost } from "./state";

/** What a screen reader reads for an {@link AccessibleView}. */
export interface AccessibilityElementProps {
  /** Read for the whole view, in place of its children one by one. Empty or absent keeps them separate. */
  accessibilityLabel?: string;
  /** Read after the label, such as what a tap does. */
  accessibilityHint?: string;
  /** `button` announces it as a button. */
  accessibilityRole?: "button" | "none";
}

/** Props of an {@link AccessibleView}: a `View`'s, and what the screen reader reads. */
export interface AccessibleViewProps extends SharedViewProps, AccessibilityElementProps {
  children?: ReactNode;
  ref?: Ref<ViewRef>;
}

interface ElementHost {
  setElement?(view: ViewRef, label: string, hint: string, button: boolean): void;
}

/**
 * A `View` that VoiceOver and TalkBack read as one element, such as a custom-drawn row: its
 * label, hint and button role go to the native view (`isAccessibilityElement` on iOS, the content
 * description and a focusable node on Android). Nitro UI's `View` has no accessibility props.
 */
export function AccessibleView({
  accessibilityLabel = "",
  accessibilityHint = "",
  accessibilityRole = "none",
  ref,
  ...props
}: AccessibleViewProps): ReactNode {
  const own = useRef<ViewRef | null>(null);
  const attach = useCallback(
    (view: ViewRef | null) => {
      own.current = view;
      if (typeof ref === "function") ref(view);
      else if (ref != null) (ref as { current: ViewRef | null }).current = view;
    },
    [ref],
  );
  useLayoutEffect(() => {
    const view = own.current;
    if (view === null) return;
    (accessibilityHost() as ElementHost | undefined)?.setElement?.(
      view,
      accessibilityLabel,
      accessibilityHint,
      accessibilityRole === "button",
    );
  }, [accessibilityLabel, accessibilityHint, accessibilityRole]);
  return <View ref={attach} {...props} />;
}
