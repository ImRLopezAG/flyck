import type { RouterHistory } from "@tanstack/history";
import {
  RouterCore,
  type AnyRoute,
  type RouterConstructorOptions,
  type TrailingSlashOption,
} from "@tanstack/router-core";
import { batch, createAtom } from "@tanstack/store";
import { createOutletTree, type OutletTree, type OutletTreeOptions } from "../history/outletHistory";
import { deriveOutletLayout, type NavigatorInfo } from "../history/outletLayout";
import type { NativeLayout } from "../native/reconciler";
import { connectLifecycle } from "./lifecycle";
import { connectRouter } from "./runtime";
import { DefaultError, DefaultNotFound, DefaultPending } from "./defaults";
import "./augment";

/** Nitro UI apps have no web origin; router-core still needs one to resolve hrefs. */
const APP_ORIGIN = "nitro://app";

const storeConfig = () => ({ createMutableStore: createAtom, createReadonlyStore: createAtom, batch });

export type NitroRouterOptions<
  TRouteTree extends AnyRoute,
  TTrailingSlashOption extends TrailingSlashOption = "never",
  TDefaultStructuralSharingOption extends boolean = false,
  TDehydrated extends Record<string, any> = Record<string, any>,
> = Omit<
  RouterConstructorOptions<
    TRouteTree,
    TTrailingSlashOption,
    TDefaultStructuralSharingOption,
    RouterHistory,
    TDehydrated
  >,
  "history" | "isServer" | "origin"
> & {
  /**
   * The navigation history: a tree of outlets, one per stack, tab and slot. Defaults to the
   * outlets of the route tree's navigator layouts, starting at `initialHref`. Pass an existing
   * tree to create a slot's router on it.
   */
  outlets?: OutletTree | OutletTreeOptions;
  /** With an existing outlet tree, the slot whose stack this router drives. */
  slot?: string;
  /** Where a default single-stack history starts. */
  initialHref?: string;
  /**
   * Turns on what needs the #932 and #933 fixes in nitro-ui-navigation: redirects that reset
   * stacks and tabs, and `onBeforeRemove` and `usePreventRemove` blocking native removal. Off by
   * default until a Nitro UI release contains them; apps that apply the nitro-ui-navigation patch
   * can turn it on. With it off, a redirect replaces only the current screen.
   */
  navigationFixes?: boolean;
};

/** What the root native container shows when the outlets were not derived from the route tree. */
const singleStack: NativeLayout = { kind: "stack", outlet: "main" };

function resolveOutlets(options: NitroRouterOptions<AnyRoute, TrailingSlashOption, boolean, Record<string, any>>) {
  const given = options.outlets;
  if (given !== undefined && "history" in given) return { tree: given };
  const resetOnRedirect = options.navigationFixes === true;
  if (given !== undefined) return { tree: createOutletTree({ resetOnRedirect, ...given }) };
  const derived = deriveOutletLayout(options.routeTree!, options.initialHref ?? "/");
  return {
    tree: createOutletTree({ ...derived.options, resetOnRedirect }),
    layout: derived.layout,
    navigators: derived.navigators,
  };
}

export class Router<
  in out TRouteTree extends AnyRoute,
  in out TTrailingSlashOption extends TrailingSlashOption = "never",
  in out TDefaultStructuralSharingOption extends boolean = false,
  in out TDehydrated extends Record<string, any> = Record<string, any>,
> extends RouterCore<TRouteTree, TTrailingSlashOption, TDefaultStructuralSharingOption, RouterHistory, TDehydrated> {
  /** The outlet tree this router's history reads and writes. */
  readonly outlets: OutletTree;
  /** What the root native container shows. */
  readonly nativeLayout: NativeLayout;
  /** The native container of `__root` and of each tabs layout and tab, by route id. */
  readonly navigators: Readonly<Record<string, NavigatorInfo>>;
  /** Whether features that need nitro-ui-navigation's #932 and #933 fixes are on. */
  readonly navigationFixes: boolean;
  /** Stops loading on history changes and committing matches to the outlet tree. */
  readonly disconnect: () => void;

  constructor(
    options: NitroRouterOptions<TRouteTree, TTrailingSlashOption, TDefaultStructuralSharingOption, TDehydrated>,
  ) {
    const resolved = resolveOutlets(options as never);
    const outlets = resolved.tree;
    const { outlets: _outlets, slot, initialHref: _initialHref, navigationFixes, ...routerOptions } = options;
    super(
      {
        defaultPendingComponent: DefaultPending,
        defaultErrorComponent: DefaultError,
        defaultNotFoundComponent: DefaultNotFound,
        ...routerOptions,
        history: outlets.history(slot === undefined ? undefined : { slot }),
        // Without a document router-core assumes a server, where `navigate` does nothing,
        // and without an origin it reads `window.origin`.
        isServer: false,
        origin: APP_ORIGIN,
      } as never,
      storeConfig,
    );
    this.outlets = outlets;
    this.navigationFixes = navigationFixes === true;
    this.nativeLayout = resolved.layout ?? singleStack;
    this.navigators = resolved.navigators ?? {};
    const layout = this.nativeLayout;
    const tabs = new Set(layout.tabs ?? []);
    // Tab stacks keep their root entries while the tabs screen is off the root stack, but none
    // of their routes is showing then.
    const tabsShowing = () =>
      layout.kind === "tabs" || (outlets.snapshot().outlets[layout.outlet] ?? []).some((entry) => entry.host === true);
    const stopLifecycle = connectLifecycle(this as never, outlets, (outlet) => {
      if (slot !== undefined) return outlet === slot;
      if (outlets.slots.includes(outlet)) return false;
      return !tabs.has(outlet) || tabsShowing();
    });
    const stopRouter = connectRouter(this as never, outlets, { forgetOnRedirect: !this.navigationFixes });
    this.disconnect = () => {
      stopLifecycle();
      stopRouter();
    };
  }
}

export function createRouter<
  TRouteTree extends AnyRoute,
  TTrailingSlashOption extends TrailingSlashOption = "never",
  TDefaultStructuralSharingOption extends boolean = false,
  TDehydrated extends Record<string, any> = Record<string, any>,
>(options: NitroRouterOptions<TRouteTree, TTrailingSlashOption, TDefaultStructuralSharingOption, TDehydrated>) {
  return new Router(options);
}

export type AnyNitroRouter = Router<AnyRoute, TrailingSlashOption, boolean, Record<string, any>>;
