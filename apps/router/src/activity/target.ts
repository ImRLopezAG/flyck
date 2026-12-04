import type { AnyRouter, RegisteredRouter, ToOptions } from "@tanstack/router-core";
import { latestRouter, type AnyNitroRouter } from "../router/createRouter";

/** A typed route target, as a link takes it: `to` with its `params`, `search` and `hash`. */
export type RouteTarget<TRouter extends AnyRouter = RegisteredRouter, TTo extends string | undefined = string> = ToOptions<
  TRouter,
  "/",
  TTo
>;

/** The app href of a target, built by `router` or the router the app created last. */
export function hrefOf(target: RouteTarget<AnyRouter, string | undefined>, router = latestRouter()): string {
  if (router === undefined) throw new Error("nitro-router: create the app's router before building activity targets.");
  return (router as AnyNitroRouter).buildLocation(target as never).href;
}
