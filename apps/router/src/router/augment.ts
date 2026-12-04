import type { UseNavigateResult } from "@tanstack/router-core";
import type { ComponentType, ReactNode } from "react";
import type { AnyMiddleware } from "../middleware/createMiddleware";
import type { RouteLink } from "./Link";
import type {
  UseLoaderDataRoute,
  UseLoaderDepsRoute,
  UseMatchRoute,
  UseParamsRoute,
  UseRouteContextRoute,
  UseSearchRoute,
} from "./hooks";

/** The native container a layout route renders its children in. */
export type NavigatorKind = "stack" | "tabs" | "split";

/** How a leaf route's screen is shown. `modal` and `sheet` present over the nearest root stack. */
export type Presentation = "card" | "modal" | "sheet";

/** Screen option values, named as in React Navigation. Typed per navigator by the generated route map. */
export type ScreenOptions = Record<string, unknown>;

export type RouteComponent = ComponentType;
export type ErrorRouteComponent = ComponentType<{ error: unknown; reset: () => void }>;
export type NotFoundRouteComponent = ComponentType<{ data?: unknown }>;

/**
 * Route id → the navigator that layout route renders. The generated route tree fills it in,
 * and screen options are typed from it.
 */
export interface RouteNavigators {}

/** Native screen events, alongside TanStack's `onEnter`, `onStay` and `onLeave`. */
export interface NativeRouteEvents {
  onFocus?: () => void;
  onBlur?: () => void;
  onTransitionStart?: (event: { closing: boolean }) => void;
  onTransitionEnd?: (event: { closing: boolean }) => void;
  onBeforeRemove?: (event: { preventDefault: () => void }) => void;
  onTabPress?: (event: { preventDefault: () => void }) => void;
  onTabLongPress?: () => void;
}

declare module "@tanstack/router-core" {
  export interface UpdatableRouteOptionsExtensions extends NativeRouteEvents {
    component?: RouteComponent;
    errorComponent?: false | null | undefined | ErrorRouteComponent;
    notFoundComponent?: NotFoundRouteComponent;
    pendingComponent?: RouteComponent;
    /** Makes this route a layout whose children render in a native stack, tab bar or split view. */
    navigator?: NavigatorKind;
    presentation?: Presentation;
    /** Options for this route's own screen in its parent navigator. */
    screen?: ScreenOptions;
    /** Defaults for every child screen of this layout. */
    screenOptions?: ScreenOptions;
    /** Middleware that runs before `beforeLoad` on every navigation into this route and its children. */
    middleware?: readonly AnyMiddleware[];
  }

  export interface RootRouteOptionsExtensions {
    shellComponent?: ComponentType<{ children: ReactNode }>;
  }

  export interface RouteExtensions<in out TId extends string, in out TFullPath extends string> {
    useMatch: UseMatchRoute<TId>;
    useRouteContext: UseRouteContextRoute<TId>;
    useSearch: UseSearchRoute<TId>;
    useParams: UseParamsRoute<TId>;
    useLoaderDeps: UseLoaderDepsRoute<TId>;
    useLoaderData: UseLoaderDataRoute<TId>;
    useNavigate: () => UseNavigateResult<TFullPath>;
    Link: RouteLink<TFullPath>;
  }

  export interface RouterOptionsExtensions {
    defaultComponent?: RouteComponent;
    defaultErrorComponent?: ErrorRouteComponent;
    defaultNotFoundComponent?: NotFoundRouteComponent;
    defaultPendingComponent?: RouteComponent;
  }
}
