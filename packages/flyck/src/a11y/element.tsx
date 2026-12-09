import { View, type SharedViewProps, type ViewRef } from "nitro-ui-renderer";
import {
  forwardRef,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  type ForwardRefExoticComponent,
  type ReactNode,
  type RefAttributes,
} from "react";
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

interface ElementHost {
  setElement?(view: ViewRef, label: string, hint: string, button: boolean): void;
}

/**
 * A `View` that VoiceOver and TalkBack read as one element, such as a custom-drawn row: its
 * label, hint and button role go to the native view (`isAccessibilityElement` on iOS, the content
 * description and a focusable node on Android). Nitro UI's `View` has no accessibility props.
 */
export const AccessibleView = forwardRef<
  ViewRef,
  SharedViewProps & AccessibilityElementProps & { children?: ReactNode }
>(function AccessibleView(
  { accessibilityLabel = "", accessibilityHint = "", accessibilityRole = "none", ...props },
  ref,
) {
  const own = useRef<ViewRef>(null);
  useImperativeHandle(ref, () => own.current!, []);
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
  return <View ref={own} {...props} />;
});
