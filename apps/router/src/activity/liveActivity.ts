import type { AnyRouter, RegisteredRouter } from "@tanstack/router-core";
import { nativeActivity } from "./native";
import { hrefOf, type RouteTarget } from "./target";
import { markedUrl } from "./widgets";

/** A running Live Activity, or Live Update notification on Android. */
export interface LiveActivityHandle<TState> {
  readonly id: string;
  /** Replaces the activity's state. */
  update(state: TState): void;
  /** Ends the activity and removes it. */
  end(): void;
}

export const LiveActivity = {
  /**
   * Starts a Live Activity of `name`, which the app's widget extension draws from the JSON
   * `state`. On Android it is a Live Update: an ongoing notification showing the state's
   * `title`, `text` and `progress` (0–100). A tap opens `url` through `router.openUrl` with
   * `source: 'liveActivity'`. Throws when the system refuses it, as with Live Activities off.
   */
  start<TState, TRouter extends AnyRouter = RegisteredRouter, const TTo extends string | undefined = string>(
    name: string,
    options: { state: TState; url?: RouteTarget<TRouter, TTo> },
  ): LiveActivityHandle<TState> {
    const native = nativeActivity();
    if (native === undefined) throw new Error("nitro-router: Live Activities need nitro-router's native module.");
    const url =
      options.url === undefined
        ? undefined
        : markedUrl(hrefOf(options.url as RouteTarget<AnyRouter, string>), "liveActivity");
    const id = native.startLiveActivity(name, JSON.stringify(options.state), url);
    return {
      id,
      update: (state) => native.updateLiveActivity(id, JSON.stringify(state)),
      end: () => native.endLiveActivity(id),
    };
  },
};
