import type { AnyRoute, AnyRouteMatch } from "@tanstack/router-core";
import { useKeyboardInset, View } from "nitro-ui-renderer";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import type { AnyNitroRouter } from "../router/createRouter";
import { createFocusChain, FocusChainContext } from "../ui/focusChain";
import { keyboardPadding, screenKeyboard, type ScreenKeyboard } from "./keyboard";

const ScreenKeyboardContext = createContext<ScreenKeyboard>({ dismissOnNavigate: true });

/** The keyboard options of the screen the component renders in. */
export function useScreenKeyboard(): ScreenKeyboard {
  return useContext(ScreenKeyboardContext);
}

/** Lifts the screen's content by the keyboard's height. */
function Inset({ children }: { children: ReactNode }) {
  const inset = useKeyboardInset();
  return <View layout={{ flex: 1, paddingBottom: keyboardPadding({ avoid: "inset" }, inset) }}>{children}</View>;
}

/**
 * Gives a screen its route's keyboard options, its own text field focus chain, and with
 * `avoid: 'inset'` bottom padding as high as the keyboard.
 */
export function KeyboardScreen(props: {
  router: AnyNitroRouter;
  matches: readonly AnyRouteMatch[];
  children: ReactNode;
}) {
  const { router, matches, children } = props;
  const [chain] = useState(createFocusChain);
  const options = useMemo(
    () => screenKeyboard(router.routesById as Record<string, AnyRoute>, matches),
    [router, matches],
  );
  const content = options.avoid === "inset" ? <Inset>{children}</Inset> : children;
  return (
    <ScreenKeyboardContext.Provider value={options}>
      <FocusChainContext.Provider value={chain}>{content}</FocusChainContext.Provider>
    </ScreenKeyboardContext.Provider>
  );
}
