// optional-sync — begin
import { createSync } from "../db/sync";
// optional-sync — end
// purchases — begin
import { connectPurchases } from "../purchases/connect";
// purchases — end
import type { RouterHistory } from "@tanstack/history";
import {
  RouterCore,
  type AnyRoute,
  type RouterConstructorOptions,
  type TrailingSlashOption,
} from "@tanstack/router-core";
import { batch, createAtom } from "@tanstack/store";
import {
  createOutletTree,
  DEEP_LINK_STATE,
  isRedirectState,
  pathOf,
  type OutletTree,
  type OutletTreeOptions,
} from "../history/outletHistory";
import {
  incomingUrlSource,
  initialUrlWithin,
  pluginPrefixes,
  stripPrefix,
  type OpenUrlOptions,
  type RouterLinkingOptions,
  takeSourceMarker,
  type IncomingUrl,
} from "../linking/linking";
// links — begin
import { acceptsLink, linkPolicy } from "../linking/routeLinking";
// links — end
// search-indexing — begin
import { connectSearchIndexing } from "../spotlight/connect";
// search-indexing — end
import { replaySnapshot } from "../restore/replay";
import {
  navigationStateStore,
  readSnapshot,
  recordSnapshots,
  restorable,
  takeSnapshot,
  type NavigationStateStore,
  type RestoreStateOptions,
} from "../restore/snapshot";
import { deriveOutletLayout, type NavigatorInfo } from "../history/outletLayout";
import type { NativeLayout } from "../native/reconciler";
import { connectFocus, focusedEntries } from "../native/events";
import { connectPending } from "../native/pending";
import type { AttachedSlot } from "../slots/slotRouter";
import {
  appStateOf,
  connectingWindow,
  subscribeAppState,
  type AppState,
  type AppStateListener,
} from "../state/appState";
import { connectQueryFocus } from "../state/focusManager";
// offline — begin
import { connectQueryOnline } from "../state/network";
import { reloadOnReconnect } from "../state/offline";
import { connectOfflineMutations } from "../state/sync";
// offline — end
import { isNotFound } from "./context";
import { connectLifecycle } from "./lifecycle";
import { connectRouter } from "./runtime";
import { DefaultError, DefaultNotFound, DefaultPending } from "./defaults";
import type { NavigatorScreenOptions } from "./augment";
import "./augment";
import { connectInstrumentation } from "./instrumentation";
// accessibility — begin
import { connectAccessibility } from "../a11y/connect";
// screen-security — begin
import { connectSecureScreens } from "../screen/connect";
// screen-security — end
// keyboard — begin
import { connectKeyboard } from "../native/keyboard";
// keyboard — end
// accessibility — end
// auth — begin
import { claimAuthCallback, isAuthCallback } from "../auth/callbacks";
import type { AnyAuth } from "../auth/createAuth";
import { APP_ORIGIN, connectAuth } from "../auth/requireAuth";
// auth — end
// biometric — begin
import { connectBiometricLock, trackResolvedLocation } from "../auth/lock/connect";
// biometric — end
// flags — begin
import { connectFlags } from "../flags/connect";
// flags — end
// notifications-routing — begin
import { connectNotificationRouting } from "../notifications/routing";
import type { AnyRouter, NavigateFn, NavigateOptions, RegisteredRouter } from "@tanstack/router-core";
import { toast as showToast, type ToastOptions } from "../ui/toast/index";
// notifications-routing — end

/** Nitro UI apps have no web origin; router-core still needs one to resolve hrefs. */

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
  /**
   * The runtime half of deep linking: extra URL prefixes, a launch URL the operating system
   * does not supply, and URLs that must not route. Every URL enters through `router.openUrl`.
   */
  linking?: RouterLinkingOptions;
  /**
   * The window whose app state the router follows. nitro-router/entry sets it for each window;
   * a slot's router shares its app's window.
   */
  windowId?: string;
  /**
   * Reopens the app where the user left it when the operating system closed it, with every
   * stack, tab and slot rebuilt through the normal navigation pipeline, so guards still apply.
   * A user who closes the app starts fresh, and a launch URL wins over saved state. Routes that
   * set `restore: false` are left out, together with the screens above them.
   */
  restoreState?: RestoreStateOptions;
  /**
   * Stack screen options every screen starts from, beneath its layout's `screenOptions` and its
   * own `screen`: for example `{ orientation: "portrait" }` for an app that only some screens
   * rotate. `orientation` is a request, not a lock. Android 16 ignores orientation locks on
   * screens 600dp or wider for apps targeting SDK 36, and iPad multitasking windows do not lock.
   */
  defaultScreenOptions?: NavigatorScreenOptions["stack"];
};

const MAIN_WINDOW = "main";

/** What the root native container shows when the outlets were not derived from the route tree. */
const singleStack: NativeLayout = { kind: "stack", outlet: "main" };

function resolveOutlets(options: NitroRouterOptions<AnyRoute, TrailingSlashOption, boolean, Record<string, any>>) {
  const given = options.outlets;
  if (given !== undefined && "history" in given) return { tree: given };
  const resetOnRedirect = options.navigationFixes === true;
  const buildDeepLinkStack = resetOnRedirect; // followups
  if (given !== undefined) return { tree: createOutletTree({ resetOnRedirect, buildDeepLinkStack, ...given }) };
  const derived = deriveOutletLayout(options.routeTree!, options.initialHref ?? "/");
  return {
    tree: createOutletTree({ ...derived.options, resetOnRedirect, buildDeepLinkStack }),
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
  /** Each named slot's router, by slot name; filled in by the app root from the generated slots. */
  readonly slots: Record<string, AttachedSlot> = {};
  /** Whether the screen of a native key is a visible top screen. */
  readonly isFocused: (nativeKey: string) => boolean;
  /** Whether features that need nitro-ui-navigation's #932 and #933 fixes are on. */
  readonly navigationFixes: boolean;
  /** Stack screen options beneath every screen's layout and route options. */
  readonly defaultScreenOptions: NavigatorScreenOptions["stack"];
  /** Stops loading on history changes and committing matches to the outlet tree. */
  readonly disconnect: () => void;
  /** URL prefixes `openUrl` accepts: `linking.prefixes` and those of the plugin's `linking`. */
  readonly linkingPrefixes: string[];
  /** Settles once a cold start has its launch URL, or knows it has none, and started loading. */
  readonly launched: Promise<void>;
  /** The window whose app state this router follows. */
  readonly windowId: string;
  /** Calls `listener` on each change of the window's app state; returns a function that stops it. */
  readonly subscribeAppState: (listener: AppStateListener) => () => void;
  // notifications-routing — begin
  /** Navigates; with `toast`, shows it once the navigation lands. */
  declare navigate: NavigateFn &
    (<
      TRouter extends RegisteredRouter = RegisteredRouter,
      TTo extends string | undefined = undefined,
      TFrom extends string = string,
      TMaskFrom extends string = TFrom,
      TMaskTo extends string = "",
    >(
      options: NavigateOptions<TRouter, TFrom, TTo, TMaskFrom, TMaskTo> & {
        toast?: ToastOptions<AnyRouter, string | undefined>;
      },
    ) => Promise<void>);
  // notifications-routing — end
  readonly #linking: RouterLinkingOptions | undefined;
  readonly #rewriteInput: ((options: { url: URL }) => URL | string | undefined) | undefined;

  constructor(
    options: NitroRouterOptions<TRouteTree, TTrailingSlashOption, TDefaultStructuralSharingOption, TDehydrated>,
  ) {
    const resolved = resolveOutlets(options as never);
    const outlets = resolved.tree;
    const {
      outlets: _outlets,
      slot,
      initialHref: _initialHref,
      navigationFixes,
      linking,
      windowId,
      rewrite,
      restoreState,
      defaultScreenOptions,
      ...routerOptions
    } = options;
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
    this.#linking = linking;
    // `rewrite` maps incoming URLs only, so the outlet history keeps the app's own paths.
    this.#rewriteInput = (
      rewrite as { input?: (options: { url: URL }) => URL | string | undefined } | undefined
    )?.input;
    this.linkingPrefixes = [
      ...new Set([...(linking?.prefixes ?? []), ...(slot === undefined ? pluginPrefixes() : [])]),
    ];
    // A slot's router shares the tree it was given.
    const isMainRouter = slot === undefined && resolved.layout !== undefined;
    const native = isMainRouter ? incomingUrlSource() : undefined;
    const stateStore = isMainRouter && restoreState?.enabled === true ? navigationStateStore() : undefined;
    const launching =
      native !== undefined || stateStore !== undefined || (slot === undefined && linking?.getInitialUrl !== undefined);
    // Nitro UI renders synchronously, so a store update is on screen once it returns. Reporting
    // a shown pending state starts `pendingMinMs`. A commit is not reported, since that makes
    // router-core restore scroll through `window.scrollTo`, which Nitro UI does not have.
    this.startTransition = async (update, matches) => {
      update();
      return matches?.some((match) => match.status === "pending") === true;
    };
    this.navigationFixes = navigationFixes === true;
    this.defaultScreenOptions = defaultScreenOptions ?? {};
    this.windowId = windowId ?? connectingWindow() ?? MAIN_WINDOW;
    this.subscribeAppState = (listener) => subscribeAppState(this.windowId, listener);
    const stopAppState = subscribeAppState(this.windowId, (state, previous) => {
      this.emit({ type: "onAppStateChange", state, previous, windowId: this.windowId } as never);
    });
    if (slot === undefined) {
      connectQueryFocus(routerOptions.context, this.subscribeAppState, () => this.appState);
    }
    // offline — begin
    const stopOffline: (() => void)[] = [];
    if (slot === undefined) {
      connectQueryOnline(routerOptions.context);
      stopOffline.push(
        connectOfflineMutations((routerOptions.context as { queryClient?: unknown } | undefined)?.queryClient),
        reloadOnReconnect(this as never),
      );
    }
    // offline — end
    // optional-sync — begin
    const syncPolicy = this.routeTree.options.sync;
    const syncConnection =
      slot === undefined && syncPolicy
        ? createSync(syncPolicy, {
            windowId: this.windowId,
            onPushError: () => {
              showToast.error({ title: "Could not sync changes" });
            },
          })
        : undefined;
    // optional-sync — end
    this.nativeLayout = resolved.layout ?? singleStack;
    this.navigators = resolved.navigators ?? {};
    const layout = this.nativeLayout;
    const tabs = new Set(layout.tabs ?? []);
    // Tab stacks keep their root entries while the tabs screen is off the root stack, but none
    // of their routes is showing then.
    const tabsShowing = () =>
      layout.kind === "tabs" || (outlets.snapshot().outlets[layout.outlet] ?? []).some((entry) => entry.host === true);
    // A screen is focused when it is its outlet's top screen and nothing covers it: the focused
    // tab while the tabs are on top of the root stack, the root stack otherwise.
    const visible = (outlet: string) => {
      if (slot !== undefined) return outlet === slot;
      if (outlets.slots.includes(outlet)) return false;
      if (!tabs.has(outlet)) return true;
      const snapshot = outlets.snapshot();
      const rootTop = layout.kind === "stack" ? snapshot.outlets[layout.outlet]?.at(-1) : undefined;
      return outlet === snapshot.focused && (layout.kind === "tabs" || rootTop?.host === true);
    };
    let focusedFor: { snapshot: unknown; keys: Set<string> } | undefined;
    this.isFocused = (nativeKey) => {
      const snapshot = outlets.snapshot();
      if (focusedFor?.snapshot !== snapshot) {
        focusedFor = { snapshot, keys: new Set(focusedEntries(snapshot, visible).map((entry) => entry.nativeKey)) };
      }
      return focusedFor.keys.has(nativeKey);
    };
    const instrumentation = connectInstrumentation(this as unknown as AnyNitroRouter, slot);
    // Focus runs first, so a popped screen blurs before it leaves.
    const stopFocus = connectFocus(this as never, outlets, visible);
    // accessibility — begin
    const stopAccessibility = slot === undefined ? connectAccessibility(this as never, outlets, visible) : undefined;
    // accessibility — end
    // screen-security — begin
    const stopSecureScreens =
      slot === undefined ? connectSecureScreens(this as never, outlets, visible, () => this.slots) : undefined;
    // screen-security — end
    // keyboard — begin
    const stopKeyboard = connectKeyboard(this as never, outlets, visible);
    // keyboard — end
    const stopLifecycle = connectLifecycle(this as never, outlets, (outlet) => {
      if (slot !== undefined) return outlet === slot;
      if (outlets.slots.includes(outlet)) return false;
      return !tabs.has(outlet) || tabsShowing();
    });
    const stopRouter = connectRouter(this as never, outlets, {
      forgetOnRedirect: !this.navigationFixes,
      deferInitialLoad: launching,
    });
    const stopPending = connectPending(this as never, outlets);
    this.launched = launching ? this.#launch(native, stateStore, restoreState?.maxAgeMs) : Promise.resolve();
    const stopSnapshots =
      stateStore === undefined
        ? undefined
        : recordSnapshots({
            subscribe: outlets.subscribe,
            take: () => takeSnapshot(outlets.snapshot(), (outlet, href) => this.#canRestore(outlet, href)),
            save: (snapshot) => stateStore.save(this.windowId, snapshot),
          });
    const stopIncoming = native?.subscribe(({ url, source, windowId: target }) => {
      if (target !== undefined && target !== this.windowId) return;
      // A plain link's source stays open, so a widget or Live Activity marker can name it.
      void this.launched.then(() => this.openUrl(url, source === undefined || source === "link" ? {} : { source }));
    });
    // search-indexing — begin
    const stopSearchIndexing = isMainRouter ? connectSearchIndexing(this as never) : undefined;
    // search-indexing — end
    // auth — begin
    const rootAuth = (this.routeTree.options as { auth?: AnyAuth }).auth;
    const stopAuth = rootAuth === undefined ? undefined : connectAuth(this as never, rootAuth);
    // auth — end
    // biometric — begin
    const stopLock =
      rootAuth === undefined || slot !== undefined ? undefined : connectBiometricLock(this as never, rootAuth);
    const stopResolved = slot === undefined ? trackResolvedLocation(this as never) : undefined;
    // biometric — end
    // flags — begin
    const stopFlags = slot === undefined ? connectFlags(this as never) : undefined;
    // flags — end
    // notifications-routing — begin
    // `navigate({ toast })` shows the toast once the navigation lands.
    const navigate = this.navigate;
    this.navigate = (async (navigateOptions: { toast?: ToastOptions<AnyRouter, string | undefined> }) => {
      const { toast: landed, ...rest } = navigateOptions;
      const result = await navigate(rest as never);
      if (landed !== undefined) showToast(landed as never);
      return result;
    }) as typeof navigate;
    const stopNotifications = slot === undefined ? connectNotificationRouting(this as never) : undefined;
    // notifications-routing — end
    // purchases — begin
    const purchaseOptions = (this.routeTree.options as { purchases?: import("../purchases/types").PurchasesOptions })
      .purchases;
    const stopPurchases = purchaseOptions === undefined ? undefined : connectPurchases(this as never, purchaseOptions);
    // purchases — end
    this.disconnect = () => {
      // flags — begin
      stopFlags?.();
      // flags — end
      // notifications-routing — begin
      stopNotifications?.();
      // notifications-routing — end
      // purchases — begin
      stopPurchases?.();
      // purchases — end
      // search-indexing — begin
      stopSearchIndexing?.();
      // search-indexing — end
      // auth — begin
      stopAuth?.();
      // auth — end
      // biometric — begin
      stopLock?.();
      stopResolved?.();
      // biometric — end
      instrumentation?.dispose();
      stopIncoming?.();
      stopSnapshots?.();
      stopAppState();
      stopPending();
      stopFocus();
      // screen-security — begin
      stopSecureScreens?.();
      // screen-security — end
      // accessibility — begin
      stopAccessibility?.();
      // keyboard — begin
      stopKeyboard();
      // keyboard — end
      // accessibility — end
      stopLifecycle();
      // optional-sync — begin
      syncConnection?.dispose();
      // optional-sync — end
      // offline — begin
      for (const stop of stopOffline) stop();
      // offline — end
      stopRouter();
    };
  }
  get appState(): AppState {
    return appStateOf(this.windowId);
  }

  /**
   * The one way in for deep links, notification taps, shortcuts, widgets, Live Activities and
   * Handoff. A URL outside the linking prefixes, or one `linking.filter` rejects, is ignored and
   * resolves to false. Otherwise it passes through `rewrite`, is matched, and, with
   * `navigationFixes` on, builds the target's full stack (only the target opens with it off); `source` reaches middleware and `onEnter` as `location.state.source`.
   */
  async openUrl(url: string, options: OpenUrlOptions = {}): Promise<boolean> {
    const marked = takeSourceMarker(url);
    const href = this.#incomingHref(marked.url);
    if (href === undefined) return false;
    // An explicit source wins; a widget or Live Activity marker only fills in for the default.
    const source = options.source ?? marked.source ?? "link";
    await this.navigate({ href, state: { source, [DEEP_LINK_STATE]: true } } as never);
    return true;
  }

  /**
   * The app href `openUrl` would open for `url`, after the linking prefixes, `linking.filter`,
   * `rewrite` and the target route's `linking`; undefined when it would refuse the URL. It opens
   * nothing and leaves a pending sign-in alone.
   */
  resolveIncomingUrl(url: string): string | undefined {
    return this.#incomingHref(takeSourceMarker(url).url, false);
  }

  /**
   * The app href an incoming URL routes to, or undefined when it must not route. An app path
   * such as `/notes/42`, which shortcuts and Handoff hand over, routes as it is.
   */
  #incomingHref(url: string, claim = true): string | undefined {
    // auth — begin
    // A login callback goes to the pending `openAuthSession` and never routes as a screen.
    if (claim ? claimAuthCallback(url) : isAuthCallback(url)) return undefined;
    // auth — end
    const isAppPath = /^\/(?![/\\])/.test(url);
    const path = isAppPath ? url : stripPrefix(url, this.linkingPrefixes);
    if (path === undefined) return undefined;
    if (this.#linking?.filter !== undefined && !this.#linking.filter(url)) return undefined;
    // `nitro:` is not a special scheme, so its URLs have no origin to compare; compare the parts.
    const inApp = (url: URL) => `${url.protocol}//${url.host}` === APP_ORIGIN;
    let target = new URL(path, APP_ORIGIN);
    if (!inApp(target)) return undefined;
    const rewritten = this.#rewriteInput?.({ url: target });
    if (rewritten !== undefined) target = typeof rewritten === "string" ? new URL(rewritten, APP_ORIGIN) : rewritten;
    // A rewrite cannot send a URL out of the app.
    if (!inApp(target)) return undefined;
    // links — begin
    // A URL under a prefix is a deep link, which a route's `linking` can refuse; an app path is not.
    if (!isAppPath && !acceptsLink(linkPolicy(this.getMatchedRoutes(target.pathname)[0]), url)) return undefined;
    // links — end
    return `${target.pathname}${target.search}${target.hash}`;
  }

  /** Whether no route an outlet's href shows sets `restore: false`. */
  #canRestore(outlet: string, href: string) {
    const router = this.slots[outlet]?.router ?? this;
    return restorable(router.getMatchedRoutes(pathOf(href)!)[0]);
  }

  /**
   * Cold start: the outlets start at the launch URL, the native one or `getInitialUrl`'s, and
   * the first load runs after it is known. The target's ancestors go beneath it only once it
   * commits without a redirect or not-found. Without a launch URL, state the system saved is
   * rebuilt over the initial route.
   */
  async #launch(
    native: { takeInitialUrl(windowId: string): IncomingUrl | undefined } | undefined,
    stateStore: NavigationStateStore | undefined,
    maxAgeMs: number | undefined,
  ) {
    const nativeUrl = native?.takeInitialUrl(this.windowId);
    const saved = stateStore?.takeRestored(this.windowId);
    const getInitialUrl = this.#linking?.getInitialUrl;
    const launch: IncomingUrl | undefined =
      nativeUrl !== undefined
        ? nativeUrl
        : getInitialUrl === undefined
          ? undefined
          : await initialUrlWithin(getInitialUrl);
    const marked = launch === undefined ? undefined : takeSourceMarker(launch.url);
    const href = marked === undefined ? undefined : this.#incomingHref(marked.url);
    if (href !== undefined) {
      const key = this.outlets.launch(href, {
        source: launch!.source !== undefined && launch!.source !== "link" ? launch!.source : (marked!.source ?? "link"),
      });
      const stop = this.subscribe("onResolved", ({ toLocation }) => {
        stop();
        const redirected = isRedirectState(toLocation.state);
        const missing = this.state.matches.some((match) => isNotFound(match as never));
        if (!redirected && !missing && toLocation.state.__TSR_key === key) this.outlets.hydrate(key);
        else this.outlets.hydrate("");
      });
      // Starting over at the target notifies the history, which loads it.
      return;
    }
    await this.load();
    const restored = saved === undefined ? undefined : readSnapshot(saved, { maxAgeMs, now: Date.now() });
    if (restored !== undefined) await replaySnapshot(this as never, restored);
  }
}

let latest: AnyNitroRouter | undefined;

/**
 * The app router created last, not counting slot routers. Every window's router has the same
 * route tree, so module functions such as `setShortcuts` build hrefs with it.
 */
export const latestRouter = () => latest;

export function createRouter<
  TRouteTree extends AnyRoute,
  TTrailingSlashOption extends TrailingSlashOption = "never",
  TDefaultStructuralSharingOption extends boolean = false,
  TDehydrated extends Record<string, any> = Record<string, any>,
>(options: NitroRouterOptions<TRouteTree, TTrailingSlashOption, TDefaultStructuralSharingOption, TDehydrated>) {
  const router = new Router(options);
  // A slot's router has the slot's tree; module functions build app hrefs with the app's router.
  if ((options as { slot?: string }).slot === undefined) latest = router as unknown as AnyNitroRouter;
  return router;
}

export type AnyNitroRouter = Router<AnyRoute, TrailingSlashOption, boolean, Record<string, any>>;
