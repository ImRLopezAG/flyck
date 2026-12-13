import type { AnyRouter, Register, RegisteredRouter } from "@tanstack/router-core";
import { useContext, useMemo, type ComponentProps, type ReactNode } from "react";
import { hrefOf, type RouteTarget } from "../navigation/target";
import { RouterContext } from "../router/context";
import { latestRouter, type AnyFlyck } from "../router/createRouter";
import { getTheme } from "../extensions/presentation";
import type { ToastOptions } from "./options";
import { dismissToast, presentToast } from "./presenter";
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

export type { ToastOptions } from "./options";
export { setToastPresenter, toastQueue, type ToastPresenter } from "./presenter";

const DEFAULT_MAX_VISIBLE = 3;

interface RouterView {
  routeTree: { options: { toast?: ToastRootOption } };
  routesById: Record<string, { options: { toast?: ToastRouteOption } }>;
  state: { matches: readonly { routeId: string }[] };
}

/** `__root`'s config and the nearest matched route's override, for the theme shown now. */
function configs(app: AnyFlyck | undefined): { root: ToastRootConfig; route: ToastAppearance } {
  const router = app as unknown as RouterView | undefined;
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

/**
 * `toast`'s type, written out so published declarations keep the registered router and `__root`'s
 * variants. An inferred type is resolved when the package is built, before any app registers them.
 */
export interface ToastApi {
  <TRouter extends AnyRouter = RegisteredRouter, const TTo extends string | undefined = undefined>(
    options: ToastOptions<TRouter, TTo>,
  ): string;
  success: Shortcut;
  error: Shortcut;
  warning: Shortcut;
  /** Renders any Nitro UI tree as a toast; its `dismiss` closes it. */
  custom<TRouter extends AnyRouter = RegisteredRouter, const TTo extends string | undefined = undefined>(
    render: (props: ToastRenderProps) => ReactNode,
    options?: CustomToastOptions<TRouter, TTo>,
  ): string;
  /** Shows one of `__root`'s named variants: a `render` variant with its component's props, else with toast options. */
  variant<TName extends Extract<keyof RegisteredVariants, string>>(
    name: TName,
    ...args: VariantArgs<RegisteredVariants[TName]>
  ): string;
  /** Removes a toast, on screen or waiting. */
  dismiss(id: string): void;
}

function enqueue(
  options: ToastAppearance & {
    title?: string;
    description?: string;
    action?: ToastAction;
    to?: string;
    props?: Record<string, unknown>;
  },
  variant: string | undefined,
  render: ResolvedToast["render"] | undefined,
  resolvedConfigs: { root: ToastRootConfig; route: ToastAppearance } | undefined,
  router: AnyFlyck | undefined,
): string {
  const { to, params, search, hash, props, ...call } = options as typeof options & {
    params?: unknown;
    search?: unknown;
    hash?: unknown;
  };
  const href = to === undefined ? undefined : hrefOf({ to, params, search, hash } as never, router);
  const { root, route } = resolvedConfigs ?? configs(router);
  const resolved = resolveToast({
    root,
    route,
    ...(variant === undefined ? {} : { variant }),
    call: { ...call, ...(href === undefined ? {} : { href }), ...(props === undefined ? {} : { props }) },
  });
  if (render !== undefined) resolved.render = render;
  return presentToast(resolved, root.maxVisible ?? DEFAULT_MAX_VISIBLE, router as never);
}

type Shortcut = <TRouter extends AnyRouter = RegisteredRouter, const TTo extends string | undefined = undefined>(
  titleOrOptions: string | ToastOptions<TRouter, TTo>,
) => string;

const shortcut =
  (variant: "success" | "error" | "warning", routerOf: () => AnyFlyck | undefined): Shortcut =>
  (titleOrOptions) =>
    enqueue(
      typeof titleOrOptions === "string" ? { title: titleOrOptions } : (titleOrOptions as never),
      variant,
      undefined,
      undefined,
      routerOf(),
    );

/**
 * Shows a toast above every navigator and modal, styled by `__root`'s `toast` config and the
 * route on screen. Returns its id, which `toast.dismiss` takes.
 */
export const toast: ToastApi = createToastApi(latestRouter);

/** A toast API whose toasts belong to the router `routerOf` returns: its window shows them and a tap navigates it. */
function createToastApi(routerOf: () => AnyFlyck | undefined): ToastApi {
  return Object.assign(
    <TRouter extends AnyRouter = RegisteredRouter, const TTo extends string | undefined = undefined>(
      options: ToastOptions<TRouter, TTo>,
    ): string => enqueue(options as never, undefined, undefined, undefined, routerOf()),
    {
      success: shortcut("success", routerOf),
      error: shortcut("error", routerOf),
      warning: shortcut("warning", routerOf),
      /** Renders any Nitro UI tree as a toast; its `dismiss` closes it. */
      custom<TRouter extends AnyRouter = RegisteredRouter, const TTo extends string | undefined = undefined>(
        render: (props: ToastRenderProps) => ReactNode,
        options?: CustomToastOptions<TRouter, TTo>,
      ): string {
        return enqueue(
          { ...(options as object) },
          undefined,
          ({ dismiss }: ToastRenderProps) => render({ dismiss }),
          undefined,
          routerOf(),
        );
      },
      /** Shows one of `__root`'s named variants: a `render` variant with its component's props, else with toast options. */
      variant(name: string, ...args: unknown[]): string {
        const [input] = args as [Record<string, unknown> | undefined];
        // Resolved once: `__root`'s toast option may be a function of the theme.
        const router = routerOf();
        const resolvedConfigs = configs(router);
        const variant = resolvedConfigs.root.variants?.[name];
        return variant?.render === undefined
          ? enqueue({ ...input }, name, undefined, resolvedConfigs, router)
          : enqueue({ props: input ?? {} }, name, undefined, resolvedConfigs, router);
      },
      /** Removes a toast, on screen or waiting. */
      dismiss(id: string): void {
        dismissToast(id);
      },
    },
  );
}

/**
 * `toast`, with its toasts tied to the router of the calling component: in a multi-window app they
 * show in that component's window only and a tap navigates that window. Outside a router, or in a
 * slot's router, it is `toast` itself, which uses the latest app router.
 */
export function useToast(): ToastApi {
  const router = useContext(RouterContext) as unknown as AnyFlyck | null;
  return useMemo(() => {
    const isSlot = (router as { options?: { slot?: string } } | null)?.options?.slot !== undefined;
    return router === null || isSlot ? toast : createToastApi(() => router);
  }, [router]);
}
