import type { AnyRouter, Register, RegisteredRouter } from "@tanstack/router-core";
import type { ComponentProps, ReactNode } from "react";
import { hrefOf, type RouteTarget } from "../../activity/target";
import { latestRouter } from "../../router/createRouter";
import { getTheme } from "../../theme/useTheme";
import { createToastQueue, type QueuedToast } from "./queue";
import {
  resolveToast,
  rootToastConfig,
  routeToastConfig,
  type ResolvedToast,
  type ToastAction,
  type ToastAppearance,
  type ToastRenderProps,
  type ToastRootConfig,
  type ToastRootOption,
  type ToastRouteOption,
} from "./resolve";

export type {
  ToastAction,
  ToastAppearance,
  ToastHaptic,
  ToastPosition,
  ToastRenderProps,
  ToastRootConfig,
  ToastRootOption,
  ToastRouteOption,
  ToastStyle,
  ToastVariant,
} from "./resolve";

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

/** `toast.custom`'s options: where and how long, and where a tap goes. */
export type CustomToastOptions<
  TRouter extends AnyRouter = RegisteredRouter,
  TTo extends string | undefined = string,
> = Pick<ToastAppearance, "position" | "offset" | "width" | "maxWidth" | "duration" | "haptic" | "swipeToDismiss"> &
  RouteTarget<TRouter, TTo>;

/** The variants `__root`'s `toast` declares, which the generated route tree registers. */
type RegisteredVariants = Register extends { toastRoot: { "~toast"?: infer TOption } }
  ? TOption extends (...args: any[]) => infer TConfig
    ? TConfig extends { variants?: infer TVariants }
      ? NonNullable<TVariants>
      : {}
    : TOption extends { variants?: infer TVariants }
      ? NonNullable<TVariants>
      : {}
  : Record<string, { render?: (props: any) => ReactNode }>;

/** What `toast.variant(name, …)` takes: the component's props for a `render` variant, else toast options. */
type VariantArgs<TVariant> = TVariant extends { render: infer TRender }
  ? TRender extends (props: any) => any
    ? [props: Omit<ComponentProps<TRender>, keyof ToastRenderProps>]
    : [props?: Record<string, unknown>]
  : [options?: Partial<ToastOptions<AnyRouter, string | undefined>>];

/** Where toasts go once resolved: the overlay's queue, or Android's Snackbar. */
export interface ToastPresenter {
  /**
   * Shows `toast` with Android's Snackbar and returns what dismisses it, or undefined to use the
   * overlay. `onDismissed` must run once the Snackbar is gone, whether it timed out, was swiped
   * away, replaced, acted on or dismissed.
   */
  snackbar?(toast: ResolvedToast, onDismissed: () => void): (() => void) | undefined;
  /** A toast became visible: play its haptic and announce it to VoiceOver and TalkBack. */
  shown?(toast: ResolvedToast): void;
}

let presenter: ToastPresenter = {};
const announced = (entry: QueuedToast) => presenter.shown?.(entry.toast);

/** The toasts the overlay shows. */
export const toastQueue = createToastQueue({ onShow: announced });

/** Installs where toasts render beyond the overlay's queue; nitro-router/entry does this. */
export function setToastPresenter(next: ToastPresenter) {
  presenter = next;
}

const DEFAULT_MAX_VISIBLE = 3;

interface RouterView {
  routeTree: { options: { toast?: ToastRootOption } };
  routesById: Record<string, { options: { toast?: ToastRouteOption } }>;
  state: { matches: readonly { routeId: string }[] };
}

/** `__root`'s config and the nearest matched route's override, for the theme shown now. */
function configs(): { root: ToastRootConfig; route: ToastAppearance } {
  const router = latestRouter() as unknown as RouterView | undefined;
  const theme = getTheme();
  if (router === undefined) return { root: {}, route: {} };
  const root = rootToastConfig(router.routeTree.options.toast, theme);
  const matches = router.state.matches;
  for (let index = matches.length - 1; index > 0; index--) {
    const option = router.routesById[matches[index]!.routeId]?.options.toast;
    if (option !== undefined) return { root, route: routeToastConfig(option, theme) };
  }
  return { root, route: {} };
}

let snackbarCounter = 0;
const snackbars = new Map<string, () => void>();

function enqueue(
  options: ToastAppearance & {
    title?: string;
    description?: string;
    action?: ToastAction;
    to?: string;
    props?: Record<string, unknown>;
  },
  variant?: string,
  render?: ResolvedToast["render"],
): string {
  const { to, params, search, hash, props, ...call } = options as typeof options & {
    params?: unknown;
    search?: unknown;
    hash?: unknown;
  };
  const href = to === undefined ? undefined : hrefOf({ to, params, search, hash } as never);
  const { root, route } = configs();
  const resolved = resolveToast({
    root,
    route,
    ...(variant === undefined ? {} : { variant }),
    call: { ...call, ...(href === undefined ? {} : { href }), ...(props === undefined ? {} : { props }) },
  });
  if (render !== undefined) resolved.render = render;
  const id = `snackbar-${snackbarCounter + 1}`;
  let gone = false;
  const dismissSnackbar = presenter.snackbar?.(resolved, () => {
    gone = true;
    snackbars.delete(id);
  });
  if (dismissSnackbar !== undefined) {
    snackbarCounter++;
    if (!gone) snackbars.set(id, dismissSnackbar);
    presenter.shown?.(resolved);
    return id;
  }
  return toastQueue.show(resolved, root.maxVisible ?? DEFAULT_MAX_VISIBLE);
}

type Shortcut = <TRouter extends AnyRouter = RegisteredRouter, const TTo extends string | undefined = undefined>(
  titleOrOptions: string | ToastOptions<TRouter, TTo>,
) => string;

const shortcut =
  (variant: "success" | "error" | "warning"): Shortcut =>
  (titleOrOptions) =>
    enqueue(typeof titleOrOptions === "string" ? { title: titleOrOptions } : (titleOrOptions as never), variant);

/**
 * Shows a toast above every navigator and modal, styled by `__root`'s `toast` config and the
 * route on screen. Returns its id, which `toast.dismiss` takes.
 */
export const toast = Object.assign(
  <TRouter extends AnyRouter = RegisteredRouter, const TTo extends string | undefined = undefined>(
    options: ToastOptions<TRouter, TTo>,
  ): string => enqueue(options as never),
  {
    success: shortcut("success"),
    error: shortcut("error"),
    warning: shortcut("warning"),
    /** Renders any Nitro UI tree as a toast; its `dismiss` closes it. */
    custom<TRouter extends AnyRouter = RegisteredRouter, const TTo extends string | undefined = undefined>(
      render: (props: ToastRenderProps) => ReactNode,
      options?: CustomToastOptions<TRouter, TTo>,
    ): string {
      return enqueue({ ...(options as object) }, undefined, ({ dismiss }: ToastRenderProps) => render({ dismiss }));
    },
    /** Shows one of `__root`'s named variants: a `render` variant with its component's props, else with toast options. */
    variant<TName extends keyof RegisteredVariants & string>(
      name: TName,
      ...args: VariantArgs<RegisteredVariants[TName]>
    ): string {
      const [input] = args as [Record<string, unknown> | undefined];
      const variant = configs().root.variants?.[name];
      return variant?.render === undefined ? enqueue({ ...input }, name) : enqueue({ props: input ?? {} }, name);
    },
    /** Removes a toast, on screen or waiting. */
    dismiss(id: string): void {
      const dismissSnackbar = snackbars.get(id);
      snackbars.delete(id);
      dismissSnackbar?.();
      toastQueue.dismiss(id);
    },
  },
);
