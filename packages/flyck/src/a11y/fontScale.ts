import type { AnyRoute } from "@tanstack/router-core";
import { Platform } from "nitro-ui-core";
import { useCallback, useContext } from "react";
import { RouterContext, useMatchScope } from "../router/context";
import { routeA11y } from "./options";
import { useAccessibility } from "./state";

/**
 * The font size to give a Nitro UI `Text` so it renders at `size` times the system's text scale,
 * held to `max`. Nitro UI's iOS text does not scale with Dynamic Type, so the scale is applied
 * here; Android multiplies by the system scale itself, so only the part above the cap is taken off.
 */
export function renderedFontSize(
  size: number,
  { scale, max, platform }: { scale: number; max?: number | undefined; platform: "ios" | "android" },
): number {
  const capped = max === undefined ? scale : Math.min(scale, max);
  return platform === "ios" ? size * capped : (size * capped) / scale;
}

/** The `maxFontScale` of the closest route in `routeIds`, leaf last, that sets one. */
export function resolveMaxFontScale(routes: Record<string, AnyRoute>, routeIds: readonly string[]): number | undefined {
  for (let index = routeIds.length - 1; index >= 0; index--) {
    const max = routeA11y(routes, routeIds[index])?.maxFontScale;
    if (max !== undefined) return max;
  }
  return undefined;
}

/**
 * A function from a design font size to the one to give `Text`, applying the system's text
 * scale up to the largest `a11y.maxFontScale` the screen's routes allow.
 */
export function useScaledFontSize(): (size: number) => number {
  const { fontScale } = useAccessibility();
  const router = useContext(RouterContext);
  const scope = useMatchScope();
  const routes = router?.routesById as Record<string, AnyRoute> | undefined;
  const ids = (scope.matches ?? router?.state.matches ?? []).map((match) => match.routeId);
  const max = routes === undefined ? undefined : resolveMaxFontScale(routes, ids);
  const platform = Platform.OS === "ios" ? "ios" : "android";
  // The same function while nothing it reads changes, so it can sit in effect and memo deps.
  return useCallback(
    (size: number) => renderedFontSize(size, { scale: fontScale, max, platform }),
    [fontScale, max, platform],
  );
}
