import { notFound } from "@tanstack/router-core";
import { createElement, type ComponentType } from "react";
import { useAssignedVariant, useExposure } from "./hooks";
import { currentFlags, watchGatedFlag } from "./registry";
import type { BooleanFlagName, ExperimentName } from "./types";

/** The route options this module reads; `flag` and `variant` are typed on the route in the augmentation. */
interface FlagRouteOptions {
  flag?: string;
  variant?: { experiment: string; components: Record<string, ComponentType> };
  component?: ComponentType;
}

export interface RouteVariant<TExperiment extends string = ExperimentName> {
  /** The experiment the route's screen follows. */
  experiment: TExperiment;
  /** The screen for each variant. The route's `component` shows while no variant is assigned. */
  components: Record<string, ComponentType>;
}

export type RouteFlag = BooleanFlagName;

/**
 * A check for a route's `flag` option, or undefined when it sets none. It throws not-found while
 * the flag is off, which router-core raises for deep links as for any other navigation.
 */
export function flagGate(options: unknown): (() => void) | undefined {
  const name = (options as FlagRouteOptions | undefined)?.flag;
  if (name === undefined) return undefined;
  watchGatedFlag(name);
  return () => {
    const store = currentFlags();
    if (store === undefined) throw new Error(`flyck: a route sets flag "${name}" but __root sets no \`flags\`.`);
    if (store.get(name) !== true) throw notFound();
  };
}

const OWN_COMPONENT = Symbol("flyck.ownComponent");

/** Replaces `component` with one that shows the screen of the user's variant. */
export function withVariant<T>(options: T): T {
  const { variant, component } = (options ?? {}) as FlagRouteOptions;
  if (variant === undefined) return options;
  const Variant = () => {
    const assigned = useAssignedVariant(variant.experiment);
    const VariantScreen =
      assigned !== undefined && Object.hasOwn(variant.components, assigned) ? variant.components[assigned] : undefined;
    // A variant with no screen falls back to `component`, so the user never saw that variant.
    useExposure(variant.experiment, VariantScreen === undefined ? undefined : assigned);
    const Screen = VariantScreen ?? component;
    return Screen === undefined ? null : createElement(Screen);
  };
  return { ...options, component: Object.assign(Variant, { [OWN_COMPONENT]: component ?? null }) } as T;
}

/** A route's options with the `component` the app wrote, not the variant wrapper. */
export function ownVariantOptions(options: Record<string, unknown>): Record<string, unknown> {
  const component = options.component as Record<symbol, unknown> | undefined;
  if (component === undefined || !(OWN_COMPONENT in component)) return options;
  return { ...options, component: component[OWN_COMPONENT] ?? undefined };
}
