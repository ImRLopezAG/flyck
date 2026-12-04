import type { RouterHistory } from "@tanstack/history";
import {
  RouterCore,
  type AnyRoute,
  type RouterConstructorOptions,
  type TrailingSlashOption,
} from "@tanstack/router-core";
import { batch, createAtom } from "@tanstack/store";
import { createOutletTree, type OutletTree, type OutletTreeOptions } from "../history/outletHistory";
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
   * The navigation history: a tree of outlets, one per stack, tab and slot. Defaults to one
   * stack starting at `initialHref`. Pass an existing tree to create a slot's router on it.
   */
  outlets?: OutletTree | OutletTreeOptions;
  /** With an existing outlet tree, the slot whose stack this router drives. */
  slot?: string;
  /** Where a default single-stack history starts. */
  initialHref?: string;
};

function resolveOutlets(options: NitroRouterOptions<AnyRoute, TrailingSlashOption, boolean, Record<string, any>>) {
  const given = options.outlets;
  if (given !== undefined && "history" in given) return given;
  return createOutletTree(
    given ?? {
      tabs: [{ id: "main", root: options.initialHref ?? "/" }],
      resolve: () => ({ outlet: "main", ancestors: [] }),
    },
  );
}

export class Router<
  in out TRouteTree extends AnyRoute,
  in out TTrailingSlashOption extends TrailingSlashOption = "never",
  in out TDefaultStructuralSharingOption extends boolean = false,
  in out TDehydrated extends Record<string, any> = Record<string, any>,
> extends RouterCore<TRouteTree, TTrailingSlashOption, TDefaultStructuralSharingOption, RouterHistory, TDehydrated> {
  /** The outlet tree this router's history reads and writes. */
  readonly outlets: OutletTree;
  /** Stops loading on history changes and committing matches to the outlet tree. */
  readonly disconnect: () => void;

  constructor(
    options: NitroRouterOptions<TRouteTree, TTrailingSlashOption, TDefaultStructuralSharingOption, TDehydrated>,
  ) {
    const outlets = resolveOutlets(options as never);
    const { outlets: _outlets, slot, initialHref: _initialHref, ...routerOptions } = options;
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
    this.disconnect = connectRouter(this as never, outlets);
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
