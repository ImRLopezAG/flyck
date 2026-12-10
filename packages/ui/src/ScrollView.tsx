import { NativeRefresh } from "./base/controls";

/** The shortest time the refresh indicator shows, so a quick refresh doesn't flash. */
const MIN_REFRESH_MS = 500;
const FILL = { flex: 1 } as const;
import { ScrollView as RendererScrollView, type ScrollViewProps as RendererScrollViewProps } from "nitro-ui-renderer";
import { useState, type ReactNode } from "react";
import { scrollDismissMode } from "flyck/kit";
import { useScreenKeyboard } from "flyck/kit";
// capabilities — begin
import { gateCapability } from "flyck/kit";
import { provideNitroModule } from "flyck/kit";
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
  if (onRefresh === undefined) return <RendererScrollView keyboardDismissMode={dismissMode} {...scroll} />;
  // The refresh wrapper takes the scroll view's place in its parent, so it takes its layout too,
  // and the scroll view fills it.
  return (
    <Refreshable onRefresh={onRefresh} refreshing={refreshing} layout={scroll.layout}>
      <RendererScrollView keyboardDismissMode={dismissMode} {...scroll} layout={FILL} />
    </Refreshable>
  );
}

function Refreshable(props: {
  onRefresh: NonNullable<ScrollViewProps["onRefresh"]>;
  refreshing: boolean | undefined;
  layout: ScrollViewProps["layout"];
  children: ReactNode;
}): ReactNode {
  const [pending, setPending] = useState(false);
  return (
    <NativeRefresh
      // Without a layout it fills its parent, as the scroll view would.
      layout={{ flexDirection: "column", ...(props.layout ?? FILL) }}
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
        } else {
          // Nothing to wait for: the indicator shows long enough to read as a refresh, and then
          // hides unless the app has set `refreshing`. Without this the pulled indicator would
          // spin until `refreshing` changed, and forever if the app never set it.
          setPending(true);
          setTimeout(() => setPending(false), MIN_REFRESH_MS);
        }
      }}
    >
      {props.children}
    </NativeRefresh>
  );
}
