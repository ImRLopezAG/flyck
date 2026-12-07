import { NitroModules } from "nitro-core";
import { Application } from "nitro-ui-renderer";
import { loadHybrid } from "flyck/kit";
import type { IncomingUrls } from "flyck/kit";
import type { NavigationState } from "flyck/kit";
import type { Relaunch } from "./commands";

/** The parts of Nitro UI's Debug dev client (`nitro-ui-dev`) a relaunch uses. */
interface DevBundles {
  getServerURL(): string;
  isSavedBundle(): boolean;
  openAfterRestart(serverURL: string, useSavedBundle: boolean): void;
}

/**
 * In a Debug build, a runtime reload goes back through the dev client's launcher, which shows its
 * server list after the first launch. Asking it to reopen the current server keeps the reload on the
 * dev server the app is running from. Release builds have no dev client, and the reload needs nothing.
 */
function keepDevServer(): void {
  try {
    const devBundles = NitroModules.getHybridClass("dev.DevBundles") as unknown as DevBundles;
    devBundles.openAfterRestart(devBundles.getServerURL(), devBundles.isSavedBundle());
  } catch {
    // No dev client, or no server selected: the reload proceeds as it would without one.
  }
}

/**
 * Prepares the native stores for a cold start, opened with the URL or not and restoring the
 * saved navigation state or not, then reloads the JavaScript runtime on the same dev server.
 * Undefined without flyck's native module.
 */
export function nativeRelaunch(): Relaunch | undefined {
  const urls = loadHybrid<IncomingUrls>("IncomingUrls");
  const state = loadHybrid<NavigationState>("NavigationState");
  if (urls === undefined || state === undefined) return undefined;
  return ({ windowId, url, restore }) => {
    urls.prepareRelaunch(url);
    state.prepareRelaunch(windowId, restore);
    keepDevServer();
    Application.reloadRuntime();
  };
}
