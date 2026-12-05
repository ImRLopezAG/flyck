import { ScrollView as RendererScrollView, type ScrollViewProps } from "nitro-ui-renderer";
import type { ReactNode } from "react";
import { scrollDismissMode } from "../native/keyboard";
import { useScreenKeyboard } from "../native/KeyboardScreen";

/**
 * Nitro UI's ScrollView, hiding the keyboard on drag as the screen's route `keyboard.dismissOnScroll`
 * asks. An explicit `keyboardDismissMode` wins.
 */
export function ScrollView(props: ScrollViewProps): ReactNode {
  const keyboard = useScreenKeyboard();
  return <RendererScrollView keyboardDismissMode={scrollDismissMode(keyboard)} {...props} />;
}
