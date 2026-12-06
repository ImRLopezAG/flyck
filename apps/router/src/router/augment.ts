import type {
  AnyContext,
  AnyRoute,
  ResolveAllParamsFromParent,
  ResolveFullSearchSchema,
  ResolveLoaderData,
  UseNavigateResult,
} from "@tanstack/router-core";
import type { SplitNavigationOptions, StackNavigationOptions, TabNavigationOptions } from "nitro-ui-navigation";
import type { ComponentType, ReactNode } from "react";
import type { AppState } from "../state/appState";
// offline — begin
import type { OfflineMode } from "../state/offline";
// offline — end
import type { AnyMiddleware } from "../middleware/createMiddleware";
import type { BarItemScreenOptions, SystemBarScreenOptions } from "../native/screenOptions";
// sheet-search — begin
import type { HeaderSearchScreenOptions } from "../native/headerSearch";
import type { SheetOptions } from "../native/sheet";
// sheet-search — end
// keyboard — begin
import type { KeyboardOptions } from "../native/keyboard";
// keyboard — end
// accessibility — begin
import type { A11yOptions } from "../a11y/options";
// accessibility — end
import type { Theme } from "../theme/defineTheme";
// i18n — begin
import type { Translator } from "../i18n/runtime/locale";
// i18n — end
import type { RouteLink } from "./Link";
import type { Register } from "./register";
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

/**
 * How a leaf route's screen is shown. `modal`, `sheet` and `fullScreen` present over the nearest
 * root stack. `fullScreen` covers the whole screen and can't be swiped away, so give it a Close item.
 */
export type Presentation =
  | "card"
  | "modal"
  | "sheet"
  // native-ui — begin
  | "fullScreen";
// native-ui — end

/** Screen option values, named as in React Navigation. Typed per navigator by the generated route map. */
export type ScreenOptions = Record<string, unknown>;

/** The screen options each navigator accepts for its screens. */
export interface NavigatorScreenOptions {
  // The router fills the navigator's own bar button data from `headerRightItems` and `toolbarItems`.
  stack: Omit<
    StackNavigationOptions,
    | "headerRightBarItems"
    // native-ui — begin
    // The router fills the leading bar buttons from `headerLeftItems`.
    | "headerLeftBarItems"
    // native-ui — end
    | "toolbarItems"
    | "onBarItemPress"
    // sheet-search — begin
    // The router fills the native search bar from `headerSearch` and the sheet from the route's `sheet`.
    | "headerSearch"
    | "headerSearchText"
    | "headerSearchScopeIndex"
    | "onHeaderSearchTextChange"
    | "onHeaderSearchScopeChange"
    | "sheetSelectedDetentIndex"
    | "onSheetDetentChange"
    // sheet-search — end
  > &
    SystemBarScreenOptions &
    BarItemScreenOptions &
    // sheet-search — begin
    HeaderSearchScreenOptions;
  // sheet-search — end
  tabs: TabNavigationOptions;
  split: SplitNavigationOptions;
}

/** The navigator a route's screen shows in: the nearest layout above it with one, else `__root`'s stack. */
export type ParentNavigator<TParentRoute> = TParentRoute extends {
  types: { id: infer TId; parentRoute: infer TGrandparent };
}
  ? TId extends keyof RouteNavigators
    ? RouteNavigators[TId]
    : TId extends "__root__"
      ? "stack"
      : ParentNavigator<TGrandparent>
  : "stack";

/** A route id without its last segment: `/_tabs/a/$id` becomes `/_tabs/a`. */
type ParentId<TId extends string> = TId extends `${infer THead}/${infer TTail}`
  ? TTail extends `${string}/${string}`
    ? `${THead}/${ParentId<TTail>}`
    : THead
  : "";

/** The navigator of the nearest layout above a route id, else `__root`'s stack. */
export type NavigatorAboveId<TId extends string> =
  ParentId<TId> extends infer TParent extends string
    ? TParent extends ""
      ? RouteNavigators extends { __root__: infer TRoot }
        ? TRoot
        : "stack"
      : TParent extends keyof RouteNavigators
        ? RouteNavigators[TParent]
        : NavigatorAboveId<TParent>
    : "stack";

/** A route's own navigator, whose screens its `screenOptions` apply to. */
export type OwnNavigator<TId> = TId extends keyof RouteNavigators ? RouteNavigators[TId] : "stack";

/** What a `screen` function receives. `loaderData` is undefined while a pushed screen is pending. */
export interface ScreenOptionsArgs<TParams, TLoaderData> extends ThemeOptionsArgs {
  params: TParams;
  loaderData: TLoaderData | undefined;
}

/** What every route option function receives: the theme for the colour scheme shown now. */
export interface ThemeOptionsArgs {
  /** The app's `src/theme.ts` theme; undefined when the app defines none. */
  theme: Register extends { theme: unknown } ? Theme : Theme | undefined;
  // i18n — begin
  /** Translates English source messages in the locale shown now; the functions re-run when it changes. */
  t: Translator;
  // i18n — end
}

/** A layout's `screenOptions`: an object, or a function of the theme. */
export type LayoutScreenOptions<TNavigator extends keyof NavigatorScreenOptions> =
  | NavigatorScreenOptions[TNavigator]
  | ((args: ThemeOptionsArgs) => NavigatorScreenOptions[TNavigator]);

export type RouteScreenOptions<TNavigator extends keyof NavigatorScreenOptions, TParams, TLoaderData, TSearch = any> =
  | SearchScreenOptions<TNavigator, TSearch>
  | ((args: ScreenOptionsArgs<TParams, TLoaderData>) => SearchScreenOptions<TNavigator, TSearch>);

// followups — begin
/**
 * A navigator's screen options with search-bound params (`headerSearch.param`, its scopes'
 * param) typed against the route's validated search params. `any` leaves them plain strings.
 */
export type SearchScreenOptions<TNavigator extends keyof NavigatorScreenOptions, TSearch = any> = {
  stack: Omit<NavigatorScreenOptions["stack"], "headerSearch"> & HeaderSearchScreenOptions<TSearch>;
  tabs: NavigatorScreenOptions["tabs"];
  split: NavigatorScreenOptions["split"];
}[TNavigator];
// followups — end

export type RouteComponent = ComponentType;
export type ErrorRouteComponent = ComponentType<{ error: unknown; reset: () => void }>;
export type NotFoundRouteComponent = ComponentType<{ data?: unknown }>;

/**
 * Route id → the navigator that layout route renders. The generated route tree fills it in,
 * and screen options are typed from it.
 */
export interface RouteNavigators {}

/**
 * Layout route id → its named slots → the paths each slot's routes take. The generated route
 * tree fills it in from `@name` folders.
 */
export interface RouteSlots {}

type UnionToIntersection<U> = (U extends unknown ? (value: U) => void : never) extends (value: infer I) => void
  ? I
  : never;

/** Every slot name → the paths its routes take. */
export type SlotPaths =
  UnionToIntersection<RouteSlots[keyof RouteSlots]> extends infer T ? { [K in keyof T]: T[K] } : never;

/** The names of a layout's own slots. */
export type LayoutSlotName<TId> = TId extends keyof RouteSlots ? keyof RouteSlots[TId] & string : never;

/** A layout's slots, as `Route.useSlots()` returns them. */
export type SlotElements<TId> = TId extends keyof RouteSlots ? { [K in keyof RouteSlots[TId]]: ReactNode } : {};

/** A navigation inside a named slot, typed against that slot's routes. */
export interface SlotNavigateOptions<TSlot extends keyof SlotPaths> {
  slot: TSlot;
  to: SlotPaths[TSlot];
  params?: Record<string, string>;
  search?: Record<string, unknown>;
  replace?: boolean;
}

/** `navigate({ to, slot })`: navigates inside a named slot only. */
export type SlotNavigate = <TSlot extends keyof SlotPaths>(options: SlotNavigateOptions<TSlot>) => Promise<void>;

/** Native screen events, alongside TanStack's `onEnter`, `onStay` and `onLeave`. */
export interface NativeRouteEvents {
  /** The route's screen became a visible top screen, including on a tab switch. */
  onFocus?: () => void;
  /** The route's screen stopped being a visible top screen; it can stay mounted underneath. */
  onBlur?: () => void;
  /** Not fired yet: nitro-ui-navigation 0.3.0 reports no transition events. */
  onTransitionStart?: (event: { closing: boolean }) => void;
  /** Not fired yet: nitro-ui-navigation 0.3.0 reports no transition events. */
  onTransitionEnd?: (event: { closing: boolean }) => void;
  /**
   * Asked before the screen is removed by the back button, a back swipe, Android Back, a sheet
   * swipe or a router `back`; `preventDefault()` keeps it, and a later `proceed()` removes it
   * after all, unless it is gone or no longer on top. A router `back` is asked in every app; the
   * native gestures need the nitro-ui-navigation build that exports `usePreventRemove`.
   */
  onBeforeRemove?: (event: { preventDefault: () => void; proceed: () => void }) => void;
  /** Not fired yet: nitro-ui-navigation 0.3.0 reports no tab press events. */
  onTabPress?: (event: { preventDefault: () => void }) => void;
  /** Not fired yet: nitro-ui-navigation 0.3.0 reports no tab press events. */
  onTabLongPress?: () => void;
}

/** What `router.subscribe('onAppStateChange')` receives when the router's window changes state. */
export interface AppStateChangeEvent {
  type: "onAppStateChange";
  state: AppState;
  previous: AppState;
  windowId: string;
}

declare module "@tanstack/router-core" {
  export interface RouterEvents {
    onAppStateChange: AppStateChangeEvent;
  }

  export interface UpdatableRouteOptionsExtensions extends NativeRouteEvents {
    component?: RouteComponent;
    errorComponent?: false | null | undefined | ErrorRouteComponent;
    notFoundComponent?: NotFoundRouteComponent;
    pendingComponent?: RouteComponent;
    /** Makes this route a layout whose children render in a native stack, tab bar or split view. */
    navigator?: NavigatorKind;
    presentation?: Presentation;
    /** Middleware that runs before `beforeLoad` on every navigation into this route and its children. */
    middleware?: readonly AnyMiddleware[];
    /**
     * `false` leaves this route and its children out of restored navigation state: its stack
     * restores up to the screen beneath it.
     */
    restore?: boolean;
    // offline — begin
    /**
     * What this route and its children do while the device is offline: `'cache'` renders cached
     * data, `'block'` shows `offlineComponent` until the network returns, and `'error'` raises an
     * `OfflineError` to `errorComponent`. `__root` sets the default; without one it is `'cache'`.
     */
    offline?: OfflineMode;
    /** Shown while the route is blocked offline; the closest one above wins, then `defaultOfflineComponent`. */
    offlineComponent?: RouteComponent;
    // offline — end
    // sheet-search — begin
    // followups: `sheet` moved to FilebaseRouteOptionsInterface, typed by the route's search params.
    // sheet-search — end
    // permissions — begin
    /**
     * Permissions this route needs. They are checked in a middleware step after the route's own
     * `middleware` and before its `beforeLoad` and loaders; while one is missing, the route shows
     * its `permissionComponent` instead of its screen.
     */
    permissions?: readonly import("../specs/Permissions.nitro").PermissionName[];
    /**
     * The screen for a missing permission: explain why it is needed, then call `request()` from a
     * button, since iOS asks only once. The closest one above wins; the default names the
     * permission and offers a button. A `blocked` permission offers `openSettings()`.
     */
    permissionComponent?: ComponentType<import("../permissions/gate").PermissionComponentProps>;
    // permissions — end
    // accessibility — begin
    /**
     * What the screen reader does when this route's screen shows, and the largest text scale
     * `useScaledFontSize` applies on it: `announce` is what it says (the screen's title by
     * default), `focus` where it lands. `__root` sets the default for every screen.
     */
    a11y?: A11yOptions;
    // accessibility — end
    // screen-security — begin
    /**
     * Keeps this route's screen out of screenshots, screen recordings and the app switcher:
     * `true` does all three. `{ screenshots: false, switcher: 'blur' }` picks them one by one,
     * where `screenshots: false` blocks capture. A child's option replaces its parent's, and
     * `__root` sets the default for every screen.
     */
    secure?: import("../screen/options").SecureOption;
    // screen-security — end
    // keyboard — begin
    /**
     * How the keyboard behaves on this route's screen: hidden on navigation (the default) and on
     * scroll, and avoided with `avoid: 'inset'`. A child's options win over its parents', and
     * `__root` sets the default for every screen.
     */
    keyboard?: KeyboardOptions;
    // keyboard — end
    // biometric — begin
    /**
     * Asks for Face ID, Touch ID or BiometricPrompt on every entry into this route, even while
     * the app is unlocked, deep links and notification taps included. A cancel stays on the
     * screen that was showing, or goes home for a deep link.
     */
    biometric?: import("../auth/lock/connect").BiometricRouteOption;
    // biometric — end
  }

  export interface FilebaseRouteOptionsInterface<
    TRegister,
    TParentRoute extends AnyRoute = AnyRoute,
    TId extends string = string,
    TPath extends string = string,
    TSearchValidator = undefined,
    TParams = {},
    TLoaderDeps extends Record<string, any> = {},
    TLoaderFn = undefined,
    TRouterContext = {},
    TRouteContextFn = AnyContext,
    TBeforeLoadFn = AnyContext,
    TRemountDepsFn = AnyContext,
    TSSR = unknown,
    TServerMiddlewares = unknown,
    THandlers = undefined,
  > {
    /**
     * Options for this route's own screen in its parent navigator: an object, or a function of
     * the route's params and loader data. Typed for that navigator.
     */
    screen?: RouteScreenOptions<
      ParentNavigator<TParentRoute>,
      ResolveAllParamsFromParent<TParentRoute, TParams>,
      ResolveLoaderData<TLoaderFn>,
      ResolveFullSearchSchema<TParentRoute, TSearchValidator> // followups
    >;
    // followups — begin
    /**
     * A `presentation: 'sheet'` route's native sheet: its detents, the one it opens at, grabber,
     * corners, whether the user can close it, and background interaction. `useSheet()` reads and
     * moves the detent, which one of the route's search params can hold.
     */
    sheet?: SheetOptions<ResolveFullSearchSchema<TParentRoute, TSearchValidator>>;
    // followups — end
    /** Defaults for every child screen of this layout, typed for its own navigator: an object, or a function of the theme. */
    screenOptions?: LayoutScreenOptions<OwnNavigator<TId>>;
    /**
     * A tabs layout's slot shown above its tab bar on every tab, such as a mini player:
     * `UITabBarController.bottomAccessory` on iOS 26 and later, a bar above the tab bar on earlier
     * iOS, and a bar above the bottom navigation on Android. The slot keeps its own routes and stack,
     * and hides with the tab bar when a screen sets `tabBarHidden`.
     */
    accessory?: OwnNavigator<TId> extends "tabs" ? LayoutSlotName<TId> : never;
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
    /** This layout's named slots, each rendered as its own native stack. */
    useSlots: () => SlotElements<TId>;
    /** Sets this screen's options from component state, over the layout's and the route's. */
    useScreenOptions: (options: NavigatorScreenOptions[NavigatorAboveId<TId & string>]) => void;
  }

  export interface RouterOptionsExtensions {
    defaultComponent?: RouteComponent;
    defaultErrorComponent?: ErrorRouteComponent;
    defaultNotFoundComponent?: NotFoundRouteComponent;
    defaultPendingComponent?: RouteComponent;
    // offline — begin
    defaultOfflineComponent?: RouteComponent;
    // offline — end
  }
}

declare module "@tanstack/history" {
  export interface HistoryState {
    /** Where the URL of a navigation started by `router.openUrl` came from. */
    source?: import("../linking/linking").UrlSource;
  }
}

// telemetry — begin
declare module "@tanstack/router-core" {
  export interface RootRouteOptionsExtensions {
    telemetry?: import("../telemetry/events").TelemetryOptions;
  }
  export interface FilebaseRouteOptionsInterface<
    TRegister,
    TParentRoute extends AnyRoute = AnyRoute,
    TId extends string = string,
    TPath extends string = string,
    TSearchValidator = undefined,
    TParams = {},
    TLoaderDeps extends Record<string, any> = {},
    TLoaderFn = undefined,
    TRouterContext = {},
    TRouteContextFn = AnyContext,
    TBeforeLoadFn = AnyContext,
    TRemountDepsFn = AnyContext,
    TSSR = unknown,
    TServerMiddlewares = unknown,
    THandlers = undefined,
  > {
    telemetry?: TId extends "__root__"
      ? import("../telemetry/events").TelemetryOptions
      : {
          name?: string;
          track?: boolean;
          properties?: (args: {
            params: ResolveAllParamsFromParent<TParentRoute, TParams>;
            loaderData: ResolveLoaderData<TLoaderFn> | undefined;
          }) => import("../telemetry/events").TelemetryProperties;
        };
  }
}
// telemetry — end

// auth — begin
declare module "@tanstack/router-core" {
  export interface RootRouteOptionsExtensions {
    /**
     * The app's `createAuth(adapter)`. Its state reaches every route as `context.auth`, the first
     * load waits for the stored session, and sign-in, sign-out and token expiry invalidate the router.
     */
    auth?: import("../auth/createAuth").AnyAuth;
  }
}
// auth — end

// flags — begin
declare module "@tanstack/router-core" {
  export interface RootRouteOptionsExtensions {
    /**
     * The app's flag provider. Cached values are read before the first load, and a fetch at start
     * and on each return to the foreground keeps them fresh. Flag names are typed from `src/flags.ts`.
     */
    flags?: import("../flags/types").FlagsOptions;
  }
  export interface UpdatableRouteOptionsExtensions {
    /**
     * The route is not found while this flag is off, including through a deep link. A flag turned
     * on or off while the app runs reloads the route.
     */
    flag?: import("../flags/types").BooleanFlagName;
    /**
     * Shows the screen of the user's variant in an experiment; `component` shows while the
     * provider has assigned none. The first screen shown sends the experiment's exposure event.
     */
    variant?: import("../flags/route").RouteVariant<import("../flags/types").ExperimentName>;
  }
}
// flags — end
// search-indexing — begin
declare module "@tanstack/router-core" {
  export interface FilebaseRouteOptionsInterface<
    TRegister,
    TParentRoute extends AnyRoute = AnyRoute,
    TId extends string = string,
    TPath extends string = string,
    TSearchValidator = undefined,
    TParams = {},
    TLoaderDeps extends Record<string, any> = {},
    TLoaderFn = undefined,
    TRouterContext = {},
    TRouteContextFn = AnyContext,
    TBeforeLoadFn = AnyContext,
    TRemountDepsFn = AnyContext,
    TSSR = unknown,
    TServerMiddlewares = unknown,
    THandlers = undefined,
  > {
    /**
     * Adds the page to the system search (Spotlight on iOS, AppSearch on Android) when it is
     * visited. `false` keeps this route and its children out. A function describes the page from its
     * params and loader data; returning `false` skips it. Without one, a page with a plain `title`
     * in its `screen` options is indexed under that title.
     */
    index?:
      | false
      | ((args: {
          params: ResolveAllParamsFromParent<TParentRoute, TParams>;
          loaderData: ResolveLoaderData<TLoaderFn> | undefined;
        }) => import("../spotlight/entry").SearchableInfo | false | undefined);
  }
}
// search-indexing — end

// links — begin
declare module "@tanstack/router-core" {
  export interface UpdatableRouteOptionsExtensions {
    /**
     * `false` leaves this route and its children out of deep links, so no custom-scheme or web
     * link opens them. `{ universal: true }` also accepts web links (universal links and App
     * Links) and puts the route in `nitro-router links export`. Without it, custom-scheme links
     * reach the route and web links do not. A child's own setting wins over its layout's.
     */
    linking?: import("../linking/routeLinking").RouteLinking;
  }
}
// links — end

// notifications-routing — begin
declare module "@tanstack/router-core" {
  export interface FilebaseRouteOptionsInterface<
    TRegister,
    TParentRoute extends AnyRoute = AnyRoute,
    TId extends string = string,
    TPath extends string = string,
    TSearchValidator = undefined,
    TParams = {},
    TLoaderDeps extends Record<string, any> = {},
    TLoaderFn = undefined,
    TRouterContext = {},
    TRouteContextFn = AnyContext,
    TBeforeLoadFn = AnyContext,
    TRemountDepsFn = AnyContext,
    TSSR = unknown,
    TServerMiddlewares = unknown,
    THandlers = undefined,
  > {
    /**
     * How notifications meet this route. `foreground({ data, params })` decides how a notification
     * arriving while this route is on screen shows: `'banner'`, `'toast'` or `'none'`. `onAction` hears
     * action buttons and replies on notifications whose URL opens this route. The nearest route
     * that sets one wins, and `__root`'s is the default; without any, foreground notifications
     * show as banners.
     */
    notification?: import("../notifications/routing").NotificationRouteOptions<
      ResolveAllParamsFromParent<TParentRoute, TParams>
    >;
  }
}
// notifications-routing — end

// notifications-routing — begin
declare module "@tanstack/router-core" {
  export interface RootRouteOptionsExtensions {
    /**
     * The app's toast defaults: position, look, duration, `maxVisible` and named `variants`, or a
     * function of `{ theme }` that runs again for each toast, so light and dark both fit.
     */
    toast?: import("../ui/toast/resolve").ToastRootOption;
  }
  export interface FilebaseRouteOptionsInterface<
    TRegister,
    TParentRoute extends AnyRoute = AnyRoute,
    TId extends string = string,
    TPath extends string = string,
    TSearchValidator = undefined,
    TParams = {},
    TLoaderDeps extends Record<string, any> = {},
    TLoaderFn = undefined,
    TRouterContext = {},
    TRouteContextFn = AnyContext,
    TBeforeLoadFn = AnyContext,
    TRemountDepsFn = AnyContext,
    TSSR = unknown,
    TServerMiddlewares = unknown,
    THandlers = undefined,
  > {
    /**
     * On `__root`, the app's toast defaults. On any other route, overrides of them while it, or a
     * child, is on screen; the nearest route's override wins.
     */
    toast?: TId extends "__root__"
      ? import("../ui/toast/resolve").ToastRootOption
      : import("../ui/toast/resolve").ToastRouteOption;
  }
}
// notifications-routing — end

// purchases — begin
declare module "@tanstack/router-core" {
  export interface RootRouteOptionsExtensions {
    purchases?: import("../purchases/types").PurchasesOptions;
  }
}
// purchases — end

// optional-sync — begin
declare module "@tanstack/router-core" {
  export interface RootRouteOptionsExtensions {
    sync?: import("../db/sync").SyncPolicy;
  }
  export interface FilebaseRouteOptionsInterface<
    TRegister,
    TParentRoute extends AnyRoute = AnyRoute,
    TId extends string = string,
    TPath extends string = string,
    TSearchValidator = undefined,
    TParams = {},
    TLoaderDeps extends Record<string, any> = {},
    TLoaderFn = undefined,
    TRouterContext = {},
    TRouteContextFn = AnyContext,
    TBeforeLoadFn = AnyContext,
    TRemountDepsFn = AnyContext,
    TSSR = unknown,
    TServerMiddlewares = unknown,
    THandlers = undefined,
  > {
    sync?: TId extends "__root__" ? import("../db/sync").SyncPolicy : never;
  }
}
// optional-sync — end
