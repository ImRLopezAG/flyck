import type { AnyRouter, RegisteredRouter } from "@tanstack/router-core";
import type { RouteTarget } from "../navigation/target";
import type { ToastAction, ToastAppearance } from "./resolve";

/** A toast's text, action and look; `to` and `params` are typed like a `Link`, and a tap navigates there. */
export type ToastOptions<
  TRouter extends AnyRouter = RegisteredRouter,
  TTo extends string | undefined = string,
> = ToastAppearance & {
  title: string;
  description?: string;
  action?: ToastAction;
  /** Runs when the toast is tapped, instead of navigating to `to`. */
  onPress?: () => void;
} & RouteTarget<TRouter, TTo>;
