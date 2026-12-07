import { Application } from "nitro-ui-renderer";
import { loadHybrid } from "flyck/kit";
import type { IncomingUrls } from "flyck/kit";
import type { NavigationState } from "flyck/kit";
import type { Relaunch } from "./commands";

/**
 * Prepares the native stores for a cold start, opened with the URL or not and restoring the
 * saved navigation state or not, then reloads the JavaScript runtime. Undefined without
 * flyck's native module.
 */
export function nativeRelaunch(): Relaunch | undefined {
  const urls = loadHybrid<IncomingUrls>("IncomingUrls");
  const state = loadHybrid<NavigationState>("NavigationState");
  if (urls === undefined || state === undefined) return undefined;
  return ({ windowId, url, restore }) => {
    urls.prepareRelaunch(url);
    state.prepareRelaunch(windowId, restore);
    Application.reloadRuntime();
  };
}
