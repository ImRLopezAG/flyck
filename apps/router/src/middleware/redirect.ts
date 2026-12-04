import type { HistoryState } from "@tanstack/history";
import {
  redirect as coreRedirect,
  type AnyRouter,
  type Redirect,
  type RedirectOptions,
  type RegisteredRouter,
} from "@tanstack/router-core";

/** History state a redirect's navigation carries, so the outlet history can tell it apart. */
export const REDIRECT_STATE = "__nitroRedirect";
export const PRESENTATION_STATE = "__nitroPresentation";

export type NitroRedirectOptions<
  TRouter extends AnyRouter = RegisteredRouter,
  TFrom extends string = string,
  TTo extends string | undefined = undefined,
  TMaskFrom extends string = TFrom,
  TMaskTo extends string = "",
> = RedirectOptions<TRouter, TFrom, TTo, TMaskFrom, TMaskTo> & {
  /** `'modal'` presents the target over the current stack instead of replacing the screen. */
  presentation?: "modal";
};

/**
 * TanStack's `redirect`, plus `presentation: 'modal'` to show the target over the current
 * stack. Thrown from middleware, `beforeLoad` or a loader.
 */
export function redirect<
  TRouter extends AnyRouter = RegisteredRouter,
  const TTo extends string | undefined = ".",
  const TFrom extends string = string,
  const TMaskFrom extends string = TFrom,
  const TMaskTo extends string = "",
>(
  options: NitroRedirectOptions<TRouter, TFrom, TTo, TMaskFrom, TMaskTo>,
): Redirect<TRouter, TFrom, TTo, TMaskFrom, TMaskTo> {
  const { presentation, ...rest } = options;
  const tags: HistoryState = { [REDIRECT_STATE]: true } as HistoryState;
  if (presentation === "modal") (tags as Record<string, unknown>)[PRESENTATION_STATE] = "modal";
  const given = rest.state;
  const state =
    typeof given === "function"
      ? (previous: never) => ({ ...(given as (previous: never) => HistoryState)(previous), ...tags })
      : given === true || given === undefined
        ? tags
        : { ...(given as HistoryState), ...tags };
  return coreRedirect({ ...rest, state } as never) as never;
}
