import type { AnyNitroRouter } from "../router/createRouter";
import { reportAppState } from "../state/appState";
import { setOverlayVisible } from "./overlayState";
import type { DevtoolsCommand } from "./protocol";

/** Reloads the JavaScript runtime as a cold start; the native side of the `relaunch` command. */
export type Relaunch = (options: { windowId: string; url?: string; restore: boolean }) => void;

/** Carries out a command from the devtools panel on `router`'s window. */
export async function runCommand(router: AnyNitroRouter, command: DevtoolsCommand, relaunch: Relaunch | undefined) {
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
  }
}
