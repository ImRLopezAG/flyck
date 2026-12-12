import type { AnyRoute, AnyRouteMatch, AnyRouter } from "@tanstack/router-core";
import { useCallback, useContext, useEffect, useState } from "react";
import type { ScreenOptions } from "../router/augment";
import { RouterContext, useMatchScope } from "../router/context";
import { ScreenOptionsContext } from "./screenOptions";

import type { SearchParam } from "./headerSearch"; // followups

/** A height a sheet rests at: `medium` is half the screen, `large` all of it, a number that fraction of it. */
export type SheetDetent = "medium" | "large" | number;

/** How a `presentation: 'sheet'` route's sheet looks and behaves. */
export interface SheetOptions<TSearch = any> {
  /**
   * The heights the sheet rests at. Android allows at most 3.
   * @defaultValue ['medium', 'large']
   */
  detents?: readonly SheetDetent[];
  /** The height it opens at. Defaults to the lowest. */
  initialDetent?: SheetDetent;
  /**
   * Whether a grabber shows at its top edge.
   * @defaultValue true
   */
  grabber?: boolean;
  /** The radius of its top corners. Defaults to the platform's own. */
  cornerRadius?: number;
  /**
   * `false` keeps the user from closing it: swipe-down, a tap outside it and Android Back do
   * nothing, though the router can still go back. A dismissible sheet asks the route's
   * `onBeforeRemove` first.
   * @defaultValue true
   */
  dismissible?: boolean;
  /**
   * Whether the screens below stay undimmed and take touches: `true` at every height, or a detent
   * to allow it up to that height. iOS only distinguishes heights; Android applies it at every height.
   */
  backgroundInteraction?: boolean | SheetDetent;
  /**
   * The search param that holds the current detent, so a deep link such as
   * `/filters?detent=large` opens the sheet there. It is used when the route has a
   * `validateSearch`, and `false` turns it off.
   * @defaultValue 'detent'
   */
  param?: SearchParam<TSearch> | false;
}

const DEFAULT_DETENTS: readonly SheetDetent[] = ["medium", "large"];

const fractionOf = (detent: SheetDetent) => (detent === "medium" ? 0.5 : detent === "large" ? 1 : detent);

/** A sheet's heights as fractions of the screen, from lowest to highest. */
export function sheetDetents(detents: readonly SheetDetent[] = DEFAULT_DETENTS): number[] {
  if (detents.length === 0) throw new Error("A sheet needs at least one detent.");
  const fractions = detents.map(fractionOf);
  for (const fraction of fractions) {
    if (!(fraction > 0 && fraction <= 1)) {
      throw new Error(`Sheet detent ${fraction} must be above 0 and at most 1.`);
    }
  }
  return [...new Set(fractions)].sort((a, b) => a - b);
}

/** The detent a search value names, if the sheet has it: `large`, `medium` or a fraction. */
function detentIndexOf(fractions: readonly number[], value: unknown): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const fraction = value === "medium" || value === "large" ? fractionOf(value) : Number(value);
  const index = fractions.indexOf(fraction);
  return index === -1 ? undefined : index;
}

/** How a detent is written to the URL: by name when it has one. */
const detentName = (fraction: number): SheetDetent =>
  fraction === 0.5 ? "medium" : fraction === 1 ? "large" : fraction;

type SheetRouteOptions = { sheet?: SheetOptions; validateSearch?: unknown };

/** A sheet route's options and the search param bound to its detent, if any. */
function sheetOf(route: AnyRoute | undefined) {
  const options = route?.options as SheetRouteOptions | undefined;
  const sheet = options?.sheet ?? {};
  const param = sheet.param === false || options?.validateSearch === undefined ? undefined : (sheet.param ?? "detent");
  return { sheet, param, fractions: sheetDetents(sheet.detents) };
}

/** Listeners for each open sheet's detent, keyed by its screen's leaf match. */
const detentListeners = new Map<string, Set<(detent: SheetDetent) => void>>();

/** Writes a sheet's detent to its search param, replacing the history entry. */
function writeDetent(router: AnyRouter, leaf: AnyRouteMatch, param: string, detent: SheetDetent) {
  const search = { ...(leaf.search as Record<string, unknown>), [param]: detent };
  void router.navigate({ to: leaf.pathname, search, replace: true } as never);
}

/**
 * The native sheet options of a `presentation: 'sheet'` route: its heights, grabber, corners,
 * whether the user can close it, background interaction, and the detent its search param names.
 * A drag to another height is written back to that param.
 */
export function sheetScreenOptions(
  routes: Record<string, AnyRoute>,
  leaf: AnyRouteMatch | undefined,
  router: AnyRouter | null,
): ScreenOptions {
  const { sheet, param, fractions } = sheetOf(leaf === undefined ? undefined : routes[leaf.routeId]);
  const indexOf = (detent: SheetDetent | undefined, name: string) => {
    if (detent === undefined) return undefined;
    const index = fractions.indexOf(fractionOf(detent));
    if (index === -1) throw new Error(`The sheet's ${name} ${String(detent)} is not one of its detents.`);
    return index;
  };
  const interaction = sheet.backgroundInteraction;
  const undimmed =
    interaction === true
      ? fractions.length - 1
      : interaction === false || interaction === undefined
        ? undefined
        : indexOf(interaction, "backgroundInteraction");
  const selected =
    param === undefined ? undefined : detentIndexOf(fractions, (leaf?.search as Record<string, unknown>)?.[param]);
  const matchId = leaf?.id;
  return {
    presentation: "modal",
    sheetAllowedDetents: fractions,
    sheetInitialDetentIndex: indexOf(sheet.initialDetent, "initialDetent") ?? 0,
    sheetGrabberVisible: sheet.grabber ?? true,
    ...(sheet.cornerRadius === undefined ? {} : { sheetCornerRadius: sheet.cornerRadius }),
    ...(sheet.dismissible === false ? { sheetDismissible: false } : {}),
    ...(undimmed === undefined ? {} : { sheetLargestUndimmedDetentIndex: undimmed }),
    ...(selected === undefined ? {} : { sheetSelectedDetentIndex: selected }),
    onSheetDetentChange: (index: number) => {
      const fraction = fractions[index];
      if (fraction === undefined) return;
      const detent = detentName(fraction);
      if (matchId !== undefined) for (const listener of detentListeners.get(matchId) ?? []) listener(detent);
      if (param !== undefined && router !== null && leaf !== undefined) writeDetent(router, leaf, param, detent);
    },
  };
}

/** What {@link useSheet} returns. */
export interface SheetControls {
  /** The height the sheet rests at now. */
  detent: SheetDetent;
  /** Moves the sheet to one of its detents; with a bound search param, through the URL. */
  setDetent: (detent: SheetDetent) => void;
}

/**
 * The current sheet's detent, following the user's drags, and a way to move it. Call it inside
 * a `presentation: 'sheet'` route's screen.
 */
export function useSheet(): SheetControls {
  const scope = useMatchScope();
  const router = useContext(RouterContext);
  const setOptions = useContext(ScreenOptionsContext);
  const leaf = scope.matches?.at(-1);
  if (leaf === undefined || router === null || setOptions === null) {
    throw new Error("useSheet must be used inside a flyck sheet screen.");
  }
  const { sheet, param, fractions } = sheetOf(router.routesById[leaf.routeId] as AnyRoute | undefined);
  const fromSearch =
    param === undefined ? undefined : detentIndexOf(fractions, (leaf.search as Record<string, unknown>)[param]);
  const initial =
    fromSearch ??
    Math.max(0, sheet.initialDetent === undefined ? 0 : fractions.indexOf(fractionOf(sheet.initialDetent)));
  const [detent, setLocal] = useState<SheetDetent>(() => detentName(fractions[initial]!));
  // A deep link or a back navigation can change the param while the sheet stays open.
  const searched = fromSearch === undefined ? undefined : detentName(fractions[fromSearch]!);
  useEffect(() => {
    if (searched !== undefined) setLocal(searched);
  }, [searched]);
  useEffect(() => {
    const listeners = detentListeners.get(leaf.id) ?? new Set();
    detentListeners.set(leaf.id, listeners);
    listeners.add(setLocal);
    return () => {
      listeners.delete(setLocal);
      if (listeners.size === 0) detentListeners.delete(leaf.id);
    };
  }, [leaf.id]);
  const setDetent = useCallback(
    (next: SheetDetent) => {
      const index = fractions.indexOf(fractionOf(next));
      if (index === -1) throw new Error(`The sheet has no detent ${String(next)}.`);
      const name = detentName(fractions[index]!);
      setLocal(name);
      if (param !== undefined) writeDetent(router as AnyRouter, leaf, param, name);
      else setOptions({ sheetSelectedDetentIndex: index });
    },
    [router, leaf, param, setOptions, fractions],
  );
  return { detent, setDetent };
}
