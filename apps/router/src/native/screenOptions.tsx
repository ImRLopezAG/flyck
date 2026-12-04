import type { AnyRoute, AnyRouteMatch, AnyRouter } from "@tanstack/router-core";
import { createContext, useContext, useLayoutEffect, type ReactNode } from "react";
import type { Presentation, ScreenOptions } from "../router/augment";
import type { OutletEntry } from "../history/outletHistory";
import { isNotFound, MatchContext, type MatchScope } from "../router/context";
import type { AnyNitroRouter } from "../router/createRouter";
import type { MenuItem } from "../ui/action";
import { IconButton } from "../ui/Button";
import { HStack } from "../ui/layout";
import { Menu } from "../ui/Menu";

/**
 * Per-screen status bar and orientation, in React Navigation's names. A nested navigator's
 * visible screen wins over the screen it renders in. They need the nitro-ui-navigation patch.
 */
export interface SystemBarScreenOptions {
  /** `light` text and icons over dark screens, `dark` over light ones, `auto` to follow the color scheme, `inverted` for its opposite. */
  statusBarStyle?: "auto" | "inverted" | "light" | "dark";
  /** Whether the status bar is hidden while the screen is visible. */
  statusBarHidden?: boolean;
  /** How the status bar animates when the screen shows or hides it. iOS only; defaults to `fade`. */
  statusBarAnimation?: "none" | "fade" | "slide";
  /**
   * The orientations the screen asks for while it is visible. It is a request: Android 16 ignores
   * orientation locks on screens 600dp or wider for apps targeting SDK 36, and iPad multitasking
   * windows do not lock.
   */
  orientation?:
    | "default"
    | "all"
    | "portrait"
    | "portrait_up"
    | "portrait_down"
    | "landscape"
    | "landscape_left"
    | "landscape_right";
}

/** A native navigation-bar button: an icon that runs `onPress` or navigates, or opens `menu`. */
export interface HeaderBarItem {
  /** An SF Symbol name on iOS, a drawable resource name on Android. */
  icon: string;
  /** Read to accessibility. */
  title?: string;
  disabled?: boolean;
  onPress?: () => boolean | void;
  /** Opens these entries as a native menu instead of pressing. */
  menu?: readonly MenuItem<AnyRouter, string | undefined>[];
  to?: string;
  params?: unknown;
  search?: unknown;
}

/** Stack screen options that render native bar buttons. */
export interface BarItemScreenOptions {
  /** Icon buttons at the trailing edge of the navigation bar, in order; they replace `headerRight`. */
  headerRightItems?: readonly HeaderBarItem[];
}

/**
 * `headerRightItems` as the `headerRight` the navigator renders: native buttons and menus in the
 * bar, plain on iOS so the bar's own Liquid Glass shows behind them, text-style on Android.
 * The navigator patch exposes the bar's trailing edge as one custom view, so the buttons share it.
 */
function withBarItems(options: ScreenOptions): ScreenOptions {
  const items = options.headerRightItems as readonly HeaderBarItem[] | undefined;
  if (items === undefined) return options;
  const { headerRightItems: _items, ...rest } = options;
  // The bar's own style for each platform; neither platform object would survive the app's build here.
  const style = { variant: "bar" } as object;
  return {
    ...rest,
    headerRight: () => (
      <HStack spacing={4} layout={{ alignItems: "center" }}>
        {items.map(({ menu, title, ...item }, index) =>
          menu === undefined ? (
            <IconButton key={index} {...(item as object)} title={title ?? item.icon} {...style} />
          ) : (
            <Menu key={index} icon={item.icon} title={title ?? item.icon} iconOnly items={menu as never} {...style} />
          ),
        )}
      </HStack>
    ),
  };
}

/** How a modal or sheet route is presented: a full page sheet, or a sheet resting at half height. */
const presentations: Record<Presentation, ScreenOptions> = {
  card: {},
  modal: { presentation: "modal" },
  sheet: { presentation: "modal", sheetAllowedDetents: [0.5, 1], sheetGrabberVisible: true },
};

/** Options whose values render views; they render inside the route's match context. */
const RENDERED_OPTIONS = ["headerLeft", "headerRight", "headerTitle", "tabBarIcon"];

type RouteScreenOptions = {
  screen?: ScreenOptions | ((args: { params: unknown; loaderData: unknown }) => ScreenOptions);
  screenOptions?: ScreenOptions;
  presentation?: Presentation;
};

const optionsOf = (routes: Record<string, AnyRoute>, id: string | undefined) =>
  (id === undefined ? undefined : routes[id]?.options) as RouteScreenOptions | undefined;

/**
 * Wraps the options that render views so they read the screen's own matches: a `headerTitle`
 * calling `Route.useParams()` gets its route's params.
 */
export function inMatchScope(screenOptions: ScreenOptions, scope: MatchScope): ScreenOptions {
  const options = withBarItems(screenOptions);
  const wrapped = { ...options };
  for (const key of RENDERED_OPTIONS) {
    const render = options[key];
    if (typeof render !== "function") continue;
    wrapped[key] = (props: object) => (
      <MatchContext.Provider value={scope}>{(render as (props: object) => ReactNode)(props)}</MatchContext.Provider>
    );
  }
  return wrapped;
}

/**
 * A route's `screen` options: its object, or what its function returns for the route's match.
 * Without a match yet, as for a tab never opened, the function gets no params or data.
 */
export function routeScreen(
  routes: Record<string, AnyRoute>,
  routeId: string | undefined,
  match?: AnyRouteMatch,
): ScreenOptions {
  const screen = optionsOf(routes, routeId)?.screen;
  if (typeof screen !== "function") return screen ?? {};
  return screen({ params: match?.params ?? {}, loaderData: match?.loaderData });
}

/**
 * A screen's options, lowest to highest precedence: the router's `defaultScreenOptions`, its
 * presentation, the navigator layout's `screenOptions`, then the leaf route's `screen`.
 * `useScreenOptions` applies over these.
 */
export function mergeScreenOptions(
  routes: Record<string, AnyRoute>,
  layoutId: string | undefined,
  matches: readonly AnyRouteMatch[],
  options: { modal?: boolean | undefined; defaults?: ScreenOptions | undefined } = {},
): ScreenOptions {
  const leaf = matches.at(-1);
  const own = optionsOf(routes, leaf?.routeId)?.presentation ?? "card";
  // A redirect can present a card route as a modal.
  const presentation = options.modal === true && own === "card" ? "modal" : own;
  const merged = {
    ...options.defaults,
    ...presentations[presentation],
    ...optionsOf(routes, layoutId)?.screenOptions,
    ...routeScreen(routes, leaf?.routeId, leaf),
  };
  return inMatchScope(merged, { matches, routeId: leaf?.routeId });
}

/** Sets the options of the native screen rendering the current component. */
export const ScreenOptionsContext = createContext<((options: ScreenOptions) => void) | null>(null);

/**
 * Sets the current screen's options from component state, over the layout's and the route's.
 * Applied in a layout effect, so they show on the first frame.
 */
export function useScreenOptions(options: ScreenOptions): void {
  const setOptions = useContext(ScreenOptionsContext);
  const scope = useContext(MatchContext);
  if (setOptions === null) throw new Error("useScreenOptions must be used inside a nitro-router screen.");
  useLayoutEffect(() => {
    setOptions(inMatchScope(options, scope));
  });
}

/**
 * Whether a slot stack's entry shows the slot's `default.tsx`: its location matches none of the
 * slot's routes. That screen shows no header unless its own options set one.
 */
export function showsSlotDefault(router: AnyNitroRouter, outlet: string, entry: OutletEntry | undefined) {
  const leaf = (entry?.matches as readonly AnyRouteMatch[] | undefined)?.at(-1);
  return router.outlets.slots.includes(outlet) && leaf !== undefined && isNotFound(leaf);
}

/** A screen's options in its stack: the tabs host and a slot's default screen show no bar of their own. */
export function screenOptions(
  router: AnyNitroRouter,
  outlet: string,
  layoutId: string | undefined,
  entry: OutletEntry | undefined,
) {
  if (entry?.host === true) return { headerShown: false };
  const matches = entry?.matches as readonly AnyRouteMatch[] | undefined;
  if (matches === undefined) return {};
  const options = mergeScreenOptions(router.routesById as Record<string, AnyRoute>, layoutId, matches, {
    modal: entry?.modal,
    defaults: router.defaultScreenOptions as ScreenOptions,
  });
  return showsSlotDefault(router, outlet, entry) ? { ...options, headerShown: false } : options;
}

/**
 * Options a slot's default screen sets with `useScreenOptions`: setting a title shows the
 * header its stack hides, unless the options also set `headerShown`.
 */
export function slotDefaultOptions(options: ScreenOptions): ScreenOptions {
  const record = options as Record<string, unknown>;
  const setsHeader = record.title !== undefined || record.headerTitle !== undefined;
  return setsHeader ? { headerShown: true, ...options } : options;
}
