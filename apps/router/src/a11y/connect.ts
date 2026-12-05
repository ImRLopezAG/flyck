import type { AnyRoute, AnyRouteMatch, AnyRouter } from "@tanstack/router-core";
import type { OutletEntry, OutletTree } from "../history/outletHistory";
import { focusedEntries } from "../native/events";
import { routeScreen } from "../native/screenOptions";
import { routeA11y, type A11yOptions } from "./options";
import { accessibilityHost, getAccessibility } from "./state";

/** What the screen reader is told when a screen shows. */
export interface FocusRequest {
  target: "header" | "firstElement" | "none";
  announcement: string;
  /** Whether the app chose the announcement, rather than it being the screen's title. */
  custom: boolean;
}

const titleOf = (value: unknown) => (typeof value === "string" && value.trim() !== "" ? value : undefined);

/**
 * Where focus lands and what is announced for the screen of `matches`, leaf last; undefined when
 * the screen asks for neither. The leaf's own `a11y` options win over its parents'.
 */
export function focusRequest(
  routes: Record<string, AnyRoute>,
  matches: readonly AnyRouteMatch[],
): FocusRequest | undefined {
  const leaf = matches.at(-1);
  if (leaf === undefined) return undefined;
  const merged: A11yOptions = {};
  for (const match of matches) Object.assign(merged, routeA11y(routes, match.routeId));
  const screen = routeScreen(routes, leaf.routeId, leaf) as { title?: unknown; headerTitle?: unknown };
  const title = titleOf(screen.title) ?? titleOf(screen.headerTitle);
  const target = merged.focus ?? "header";
  let announcement = "";
  let custom = false;
  if (typeof merged.announce === "function") {
    announcement = merged.announce({ params: leaf.params as never, loaderData: leaf.loaderData, title });
    custom = true;
  } else if (typeof merged.announce === "string") {
    announcement = merged.announce;
    custom = true;
  } else if (merged.announce !== false) {
    announcement = title ?? "";
  }
  if (target === "none" && announcement === "") return undefined;
  return { target, announcement, custom };
}

const leafOf = (entry: OutletEntry) => (entry.matches as readonly AnyRouteMatch[] | undefined)?.at(-1);

/**
 * Moves the screen reader to each screen that becomes a visible top screen after the first,
 * and announces it, as `a11y` on its routes asks. Returns a function that stops it.
 */
export function connectAccessibility(router: AnyRouter, tree: OutletTree, includes: (outlet: string) => boolean) {
  const routes = router.routesById as Record<string, AnyRoute>;
  let shown = new Map<string, string>();
  let started = false;
  const update = () => {
    const next = new Map<string, string>();
    const fresh: OutletEntry[] = [];
    for (const entry of focusedEntries(tree.snapshot(), includes)) {
      const leaf = leafOf(entry);
      if (leaf === undefined) continue;
      next.set(entry.nativeKey, leaf.routeId);
      if (shown.get(entry.nativeKey) !== leaf.routeId) fresh.push(entry);
    }
    shown = next;
    // The first screen to show is the launch, not a navigation.
    if (!started) {
      started = next.size > 0;
      return;
    }
    const entry = fresh.at(-1);
    if (entry === undefined || !getAccessibility().screenReader) return;
    const request = focusRequest(routes, entry.matches as readonly AnyRouteMatch[]);
    if (request === undefined) return;
    try {
      accessibilityHost()?.moveFocus(request.target, request.announcement, request.custom);
    } catch (error) {
      console.error("nitro-router: moving screen reader focus failed.", error);
    }
  };
  update();
  return tree.subscribe(update);
}
