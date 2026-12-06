import type { AnyRoute } from "@tanstack/router-core";

/**
 * What a route's `secure` option asks of its screen. `true` blocks screenshots and recordings
 * and hides the screen in the app switcher. The object form picks each: `screenshots: false`
 * blocks capture (it says screenshots are not allowed), and `switcher: 'blur'` hides the screen
 * in the app switcher. A child's option replaces its parent's.
 */
export type SecureOption = boolean | { screenshots?: boolean; switcher?: "blur" | "none" };

/** What the native module is asked to do for a screen. */
export interface SecureRequest {
  blockCapture: boolean;
  hideSwitcher: boolean;
}

export const NOT_SECURE: SecureRequest = { blockCapture: false, hideSwitcher: false };

export function resolveSecure(option: SecureOption | undefined): SecureRequest {
  if (option === undefined || option === false) return NOT_SECURE;
  if (option === true) return { blockCapture: true, hideSwitcher: true };
  return { blockCapture: option.screenshots === false, hideSwitcher: option.switcher === "blur" };
}

/** The `secure` option of a route, undefined for an unknown id or a route that sets none. */
export const routeSecure = (routes: Record<string, AnyRoute>, routeId: string | undefined): SecureOption | undefined =>
  routeId === undefined ? undefined : (routes[routeId]?.options as { secure?: SecureOption } | undefined)?.secure;
