import type { AnyFlyck } from "flyck";
import { reportAppState } from "flyck/kit";
import { setOverlayVisible } from "./overlayState";
import type { DevtoolsCommand } from "./protocol";
import type { TapInspection } from "./tapInspection";

/** Reloads the JavaScript runtime as a cold start; the native side of the `relaunch` command. */
export type Relaunch = (options: { windowId: string; url?: string; restore: boolean }) => void;

/** Carries out a command from the devtools panel on `router`'s window. */
export async function runCommand(
  router: AnyFlyck,
  command: DevtoolsCommand,
  relaunch: Relaunch | undefined,
  tapInspection?: Pick<TapInspection, "start" | "stop">,
) {
  // Without `relaunch`, the relaunch commands do nothing.
  switch (command.type) {
    case "openUrl":
      await router.openUrl(command.url, { source: command.source });
      return;
    case "relaunch":
      relaunch?.({
        windowId: router.windowId,
        restore: command.restore,
        ...(command.url === undefined ? {} : { url: command.url }),
      });
      return;
    case "invalidate":
      await router.invalidate();
      return;
    case "setAppState":
      reportAppState(router.windowId, command.state);
      return;
    case "overlay":
      setOverlayVisible(command.visible);
      return;
    // tap-inspection — begin
    case "inspectTap":
      if (command.active) tapInspection?.start();
      else tapInspection?.stop();
    // tap-inspection — end
  }
}
