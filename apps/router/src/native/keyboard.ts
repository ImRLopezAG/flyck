import type { AnyRoute, AnyRouteMatch, AnyRouter } from "@tanstack/router-core";
import { Keyboard } from "nitro-ui-renderer";
import type { OutletEntry, OutletTree } from "../history/outletHistory";
import { focusedEntries } from "./events";

/** What a route's `keyboard` option sets for its screen, and for the screens of its children. */
export interface KeyboardOptions {
  /** Hides the keyboard when the user navigates away from the screen. Defaults to `true`. */
  dismissOnNavigate?: boolean;
  /**
   * Hides the keyboard when the user scrolls a nitro-router `ScrollView` on the screen: `true`
   * as soon as the drag starts, `'interactive'` following the finger. Defaults to `false`.
   */
  dismissOnScroll?: boolean | "interactive";
  /**
   * `'inset'` adds the keyboard's height to the screen's bottom padding, so content stays above
   * the keyboard, in sheets too. Defaults to `'none'`.
   */
  avoid?: "inset" | "none";
}

/** A screen's keyboard options after merging its routes, leaf last. */
export type ScreenKeyboard = KeyboardOptions & { dismissOnNavigate: boolean };

/** The native keyboard as nitro-router uses it; tests replace it. */
export interface KeyboardHost {
  dismiss(): void;
}

const nativeHost: KeyboardHost = {
  dismiss: () => {
    Keyboard.dismiss().catch((error: unknown) => console.error("nitro-router: hiding the keyboard failed.", error));
  },
};

let host: KeyboardHost | undefined;

/** Replaces the native keyboard, as tests do; `undefined` restores it. */
export function configureKeyboard(next: KeyboardHost | undefined) {
  host = next;
}

const routeKeyboard = (routes: Record<string, AnyRoute>, routeId: string) =>
  (routes[routeId]?.options as { keyboard?: KeyboardOptions } | undefined)?.keyboard;

/** The keyboard options for the screen of `matches`: the leaf's own win over its parents'. */
export function screenKeyboard(routes: Record<string, AnyRoute>, matches: readonly AnyRouteMatch[]): ScreenKeyboard {
  const merged: ScreenKeyboard = { dismissOnNavigate: true };
  for (const match of matches) Object.assign(merged, routeKeyboard(routes, match.routeId));
  return merged;
}

/** The screen's extra bottom padding for a keyboard `inset` points high. */
export const keyboardPadding = (options: KeyboardOptions, inset: number) => (options.avoid === "inset" ? inset : 0);

/** How a scroll view on the screen hides the keyboard. */
export function scrollDismissMode(options: KeyboardOptions): "none" | "onDrag" | "interactive" {
  if (options.dismissOnScroll === "interactive") return "interactive";
  return options.dismissOnScroll === true ? "onDrag" : "none";
}

const matchesOf = (entry: OutletEntry) => entry.matches as readonly AnyRouteMatch[] | undefined;

/**
 * Hides the keyboard whenever the visible top screens change, unless the screen the user left
 * sets `dismissOnNavigate: false`. Returns a function that stops it.
 */
export function connectKeyboard(router: AnyRouter, tree: OutletTree, includes: (outlet: string) => boolean) {
  const routes = router.routesById as Record<string, AnyRoute>;
  let shown = new Map<string, OutletEntry>();
  const update = () => {
    const next = new Map(focusedEntries(tree.snapshot(), includes).map((entry) => [entry.nativeKey, entry]));
    const left = [...shown.values()].filter((entry) => !next.has(entry.nativeKey));
    shown = next;
    const dismiss = left.some((entry) => screenKeyboard(routes, matchesOf(entry) ?? []).dismissOnNavigate);
    if (!dismiss) return;
    try {
      (host ?? nativeHost).dismiss();
    } catch (error) {
      console.error("nitro-router: hiding the keyboard failed.", error);
    }
  };
  shown = new Map(focusedEntries(tree.snapshot(), includes).map((entry) => [entry.nativeKey, entry]));
  return tree.subscribe(update);
}
