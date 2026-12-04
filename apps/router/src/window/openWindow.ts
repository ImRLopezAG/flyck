import type { AnyRouter, RegisteredRouter } from "@tanstack/router-core";
import { hrefOf, type RouteTarget } from "../activity/target";
import { latestRouter, type AnyNitroRouter } from "../router/createRouter";
import { primaryWindow } from "../state/appState";

/** Opens an app href in a new window; returns false where the platform has no second window. */
export type WindowOpener = (href: string) => boolean;

let opener: WindowOpener | undefined;

/** Installs the native window opener; nitro-router/entry does this. */
export function setWindowOpener(next: WindowOpener | undefined) {
  opener = next;
}

/**
 * Opens the target in a new window: a new scene on iPadOS, a new task beside the current one on
 * Android. Where the device or app has a single window, it navigates there instead. Resolves to
 * whether a window was opened.
 */
export async function openWindow<
  TRouter extends AnyRouter = RegisteredRouter,
  const TTo extends string | undefined = string,
>(target: RouteTarget<TRouter, TTo>, router: AnyNitroRouter | undefined = latestRouter()): Promise<boolean> {
  const href = hrefOf(target as RouteTarget<AnyRouter, string>, router);
  if (opener?.(href) === true) return true;
  await router!.navigate({ href } as never);
  return false;
}

/** A window as `useWindow` reports it. */
export interface WindowInfo {
  id: string;
  /** Whether it is the app's first window. */
  isPrimary: boolean;
}

export function windowOf(router: AnyNitroRouter): WindowInfo {
  const primary = primaryWindow();
  return { id: router.windowId, isPrimary: primary === undefined || primary === router.windowId };
}
