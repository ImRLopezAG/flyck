import { NativeRefresh } from "./base/controls";

/** The shortest time the refresh indicator shows, so a quick refresh doesn't flash. */
const MIN_REFRESH_MS = 500;
import { ScrollView as RendererScrollView, type ScrollViewProps as RendererScrollViewProps } from "nitro-ui-renderer";
import { useState, type ReactNode } from "react";
import { scrollDismissMode } from "../native/keyboard";
import { useScreenKeyboard } from "../native/KeyboardScreen";
// capabilities — begin
import { gateCapability } from "../capabilities/gate";
import { provideNitroModule } from "../capabilities/define";
import * as renderer from "nitro-ui-renderer";

provideNitroModule("nitro-ui-renderer", renderer);
// capabilities — end

/** Props for a {@link ScrollView}. */
export type ScrollViewProps = RendererScrollViewProps & {
  /**
   * Turns on pull-to-refresh: a UIRefreshControl on iOS and Material's pull indicator on Android.
   * Return a promise to keep the indicator up until it settles, or control it with `refreshing`.
   */
  onRefresh?: () => void | Promise<unknown>;
  /** Shows the refresh indicator while true, for a refresh the app started itself. */
  refreshing?: boolean;
};

/**
 * Nitro UI's ScrollView, hiding the keyboard on drag as the screen's route `keyboard.dismissOnScroll`
 * asks, and with pull-to-refresh when it has `onRefresh`. An explicit `keyboardDismissMode` wins.
 */
export function ScrollView(props: ScrollViewProps): ReactNode {
  const { onRefresh, refreshing, ...scroll } = props;
  const keyboard = useScreenKeyboard();
  // capabilities — begin
  const dismissMode = scroll.keyboardDismissMode ?? scrollDismissMode(keyboard);
  if (dismissMode !== undefined && dismissMode !== "none") gateCapability("keyboardDismissMode");
  // capabilities — end
  const content = <RendererScrollView keyboardDismissMode={dismissMode} {...scroll} />;
  if (onRefresh === undefined) return content;
  return (
    <Refreshable onRefresh={onRefresh} refreshing={refreshing} layout={scroll.layout}>
      {content}
    </Refreshable>
  );
}

function Refreshable(props: {
  onRefresh: NonNullable<ScrollViewProps["onRefresh"]>;
  refreshing: boolean | undefined;
  layout: ScrollViewProps["layout"];
  children: ReactNode;
}): ReactNode {
  const [pending, setPending] = usePending();
  return (
    <NativeRefresh
      // The scroll view fills it, as it would fill its parent without one.
      layout={{
        flex: 1,
        flexDirection: "column",
        ...(props.layout?.flex === undefined ? {} : { flex: props.layout.flex }),
      }}
      // The platform's own colours: iOS's grey spinner, as Mail's, and Material's primary arc.
      tintColor={-1}
      refreshing={props.refreshing === true || pending}
      onRefresh={() => {
        const result = props.onRefresh();
        if (result instanceof Promise) {
          setPending(true);
          const started = Date.now();
          void result.finally(() =>
            setTimeout(() => setPending(false), Math.max(0, MIN_REFRESH_MS - (Date.now() - started))),
          );
        } else if (props.refreshing === undefined) {
          // Nothing to wait for: the indicator still shows long enough to read as a refresh.
          setPending(true);
          setTimeout(() => setPending(false), MIN_REFRESH_MS);
        }
      }}
    >
      {props.children}
    </NativeRefresh>
  );
}

function usePending() {
  return useState(false);
}
