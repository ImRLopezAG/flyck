import type { AnyRoute, AnyRouteMatch, AnyRouter } from "@tanstack/router-core";
import { Platform } from "nitro-ui-core";
import { createContext, useContext, useLayoutEffect, type ReactNode } from "react";
import type { Presentation, ScreenOptions } from "../router/augment";
import type { OutletEntry } from "../history/outletHistory";
import { isNotFound, MatchScopeProvider, RouterContext, useMatchScope, type MatchScope } from "../router/context";
import type { AnyFlyck } from "../router/createRouter";
import { menuOf, runRouteAction, type MenuItem } from "../navigation/action";
import { controlPalette, getTheme, materialSeed } from "../extensions/presentation";
import type { Theme } from "../theme/defineTheme";
// capabilities — begin
import { gateScreenOptions } from "../capabilities/gate";
// capabilities — end
// sheet-search — begin
import { cancelHeaderSearchWrite, withHeaderSearch } from "./headerSearch";
import { sheetScreenOptions } from "./sheet";
// sheet-search — end
// i18n — begin
import { getTranslator } from "../extensions/presentation";
import type { Translator } from "../router/translator";
// i18n — end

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

/** A native bar button: an icon or title that runs `onPress` or navigates, or opens `menu`. */
export interface HeaderBarItem {
  /** Shown when there is no icon, in the Android overflow menu, and read to accessibility. */
  title: string;
  /** An SF Symbol name on iOS, a drawable resource name on Android. */
  icon?: string;
  disabled?: boolean;
  onPress?: () => boolean | void;
  /** Opens these entries as a native menu instead of pressing. */
  menu?: readonly MenuItem<AnyRouter, string | undefined>[];
  /**
   * `prominent` marks the confirming action, such as Save or Done: tinted Liquid Glass on iOS 26
   * and a text action in the primary colour on Android. Defaults to `plain`.
   */
  style?: "plain" | "prominent";
  /** On iOS 26 neighbouring items share one Liquid Glass capsule until their `group` changes. */
  group?: string;
  to?: string;
  params?: unknown;
  search?: unknown;
  /** iOS options; they win over the shared ones. */
  ios?: {
    icon?: string;
    style?: "plain" | "prominent";
    /** Draws the system item, such as the Close glyph; `title` stays its accessibility label. */
    systemItem?: "close" | "done" | "cancel" | "save" | "add" | "edit";
  };
  /** Android options; they win over the shared ones. */
  android?: { icon?: string; style?: "plain" | "prominent" };
}

/** Stack screen options that render native bar buttons. */
export interface BarItemScreenOptions {
  /**
   * Buttons at the leading edge of the navigation bar, after the back button, in order, before
   * `headerLeft`. A `fullScreen` screen can't be swiped away on iOS, so it needs one, such as Close.
   */
  headerLeftItems?: readonly HeaderBarItem[];
  /** The title of this screen's back button on iOS, in place of the previous screen's title. */
  headerBackTitle?: string;
  /**
   * Whether the navigation bar shows a back button. The iOS edge swipe still goes back.
   * @defaultValue true
   */
  headerBackVisible?: boolean;
  /**
   * Buttons at the trailing edge of the navigation bar, in order, before `headerRight`: each its
   * own `UIBarButtonItem` (its own Liquid Glass capsule on iOS 26), and Material top-bar actions on
   * Android, which moves those without room into the overflow menu.
   */
  headerRightItems?: readonly HeaderBarItem[];
  /** Buttons in a toolbar at the bottom of the screen: above the home indicator on iOS, a bottom bar on Android. */
  toolbarItems?: readonly HeaderBarItem[];
}

/** An item as the native bar shows it. */
function nativeBarItem(item: HeaderBarItem) {
  // Screen options are plain objects, so the build keeps both platforms' objects here.
  const { ios, android, ...shared } = item;
  const { title, icon, disabled, menu, style, group, systemItem } = {
    ...shared,
    ...(Platform.OS === "ios" ? ios : android),
  } as HeaderBarItem & { systemItem?: string };
  return {
    title,
    ...(icon === undefined ? {} : { icon }),
    ...(disabled === undefined ? {} : { disabled }),
    ...(style === undefined ? {} : { style }),
    ...(group === undefined ? {} : { group }),
    ...(systemItem === undefined ? {} : { systemItem }),
    ...(menu === undefined ? {} : { menu: menuOf(menu as never) }),
  };
}

type BarPlacement = "header" | "toolbar" | "headerLeft";
type BarPress = (index: number, menuIndex: number) => void;

/**
 * Each screen's press handlers per bar, keyed by the screen's leaf match. The route's options
 * and `useScreenOptions` each set some bars, and the navigator merges their options shallowly,
 * so whichever `onBarItemPress` wins must still reach the other's items.
 */
const barPresses = new Map<string, Partial<Record<BarPlacement, BarPress>>>();

/** How many mounted screens use each key; the same route opened twice in a stack shares one. */
const screenHolds = new Map<string, number>();

/**
 * Marks a screen key as in use by a mounted screen, and returns the function that releases it.
 * The key's bar press handlers and unwritten search text go once the last screen using it does.
 */
export function holdScreenKey(screenKey: string | undefined): () => void {
  if (screenKey === undefined) return () => {};
  screenHolds.set(screenKey, (screenHolds.get(screenKey) ?? 0) + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const count = (screenHolds.get(screenKey) ?? 1) - 1;
    if (count > 0) {
      screenHolds.set(screenKey, count);
      return;
    }
    screenHolds.delete(screenKey);
    releaseBarPresses(screenKey);
    cancelHeaderSearchWrite(screenKey);
  };
}

/** Forgets a screen key's bar press handlers. */
export function releaseBarPresses(screenKey: string | undefined): void {
  if (screenKey !== undefined) barPresses.delete(screenKey);
}

/** The screens that have bar press handlers; for tests. */
export const barPressScreens = (): string[] => Array.from(barPresses.keys());

/**
 * `headerRightItems`, `headerLeftItems` and `toolbarItems` as the navigator's native bar buttons.
 * A press comes back with the bar, the item and the menu entry, and runs that entry's `onPress`
 * or navigation.
 */
function withBarItems(options: ScreenOptions, router: AnyRouter | null, screenKey: string | undefined): ScreenOptions {
  const header = options.headerRightItems as readonly HeaderBarItem[] | undefined;
  const toolbar = options.toolbarItems as readonly HeaderBarItem[] | undefined;
  const leading = options.headerLeftItems as readonly HeaderBarItem[] | undefined;
  if (header === undefined && toolbar === undefined && leading === undefined) return options;
  const { headerRightItems: _header, toolbarItems: _toolbar, headerLeftItems: _leading, ...rest } = options;
  const pressOn =
    (items: readonly HeaderBarItem[]): BarPress =>
    (index, menuIndex) => {
      const item = items[index];
      const action = menuIndex < 0 ? item : item?.menu?.[menuIndex];
      runRouteAction(router, action as never);
    };
  const own: Partial<Record<BarPlacement, BarPress>> = {
    ...(header === undefined ? {} : { header: pressOn(header) }),
    ...(toolbar === undefined ? {} : { toolbar: pressOn(toolbar) }),
    ...(leading === undefined ? {} : { headerLeft: pressOn(leading) }),
  };
  const presses = screenKey === undefined ? own : { ...barPresses.get(screenKey), ...own };
  if (screenKey !== undefined) barPresses.set(screenKey, presses);
  return {
    ...rest,
    ...(header === undefined ? {} : { headerRightBarItems: header.map(nativeBarItem) }),
    ...(toolbar === undefined ? {} : { toolbarItems: toolbar.map(nativeBarItem) }),
    ...(leading === undefined ? {} : { headerLeftBarItems: leading.map(nativeBarItem) }),
    onBarItemPress: (placement: BarPlacement, index: number, menuIndex: number) => {
      const current = screenKey === undefined ? presses : barPresses.get(screenKey);
      current?.[placement]?.(index, menuIndex);
    },
  };
}

/**
 * How a modal or sheet route is presented: a page sheet on iOS and a full-screen dialog on
 * Android, a sheet resting at half height, or a screen covering the whole display.
 */
const presentations: Record<Presentation, ScreenOptions> = {
  card: {},
  modal: { presentation: "modal" },
  sheet: { presentation: "modal", sheetAllowedDetents: [0.5, 1], sheetGrabberVisible: true },
  fullScreen: { presentation: "fullScreen" },
};

/** Options whose values render views; they render inside the route's match context. */
const RENDERED_OPTIONS = ["headerLeft", "headerRight", "headerTitle", "tabBarIcon"];

type RouteScreenOptions = {
  screen?:
    | ScreenOptions
    | ((args: { params: unknown; loaderData: unknown; theme: Theme | undefined; t: Translator }) => ScreenOptions);
  screenOptions?: ScreenOptions | ((args: { theme: Theme | undefined; t: Translator }) => ScreenOptions);
  presentation?: Presentation;
};

/**
 * The theme's colours as native bar options, under every other option: the primary colour
 * tints the bar buttons and tabs, and the background colour fills the screen. The bars keep the
 * system's own surface and title colour, so iOS shows translucent Liquid Glass bars and Android
 * Material's top bar that lifts on scroll; set `headerBackgroundColor` or `headerTitleColor` to
 * brand them. Android's tab bar seeds its Material 3 roles from the primary. Without a theme the system's own colours stay.
 */
export function themeScreenOptions(theme: Theme | undefined = getTheme()): ScreenOptions {
  if (theme === undefined) return {};
  const { primary, background } = theme.colors;
  return {
    // framework-bars — begin
    // Android's back arrow and bar actions take the seeded scheme's primary, the green the controls show.
    headerTintColor: Platform.OS === "android" ? (controlPalette()?.primary ?? primary) : primary,
    // framework-bars — end
    contentBackgroundColor: background,
    // tab-variants — begin
    // Android's bottom navigation takes Material 3's roles seeded from the primary: the selected
    // item on a secondaryContainer pill, not primary. A route's own tint still wins.
    // The seed is the one the controls use; dynamic colour sends none, so the wallpaper's roles apply.
    ...(Platform.OS === "android" ? androidTabBarColors() : { tabBarActiveTintColor: primary }),
    // tab-variants — end
  };
}

// tab-variants — begin
function androidTabBarColors(): ScreenOptions {
  const seed = materialSeed();
  return seed === undefined ? {} : { tabBarSeedColor: seed };
}
// tab-variants — end

/** A layout's `screenOptions`: its object, or what its function returns for the current theme and locale. */
export function layoutScreenOptions(
  routes: Record<string, AnyRoute>,
  layoutId: string | undefined,
  theme: Theme | undefined = getTheme(),
  // i18n — begin
  t: Translator = getTranslator(),
  // i18n — end
): ScreenOptions {
  const options = optionsOf(routes, layoutId)?.screenOptions;
  return typeof options === "function" ? options({ theme, t }) : (options ?? {});
}

const optionsOf = (routes: Record<string, AnyRoute>, id: string | undefined) =>
  (id === undefined ? undefined : routes[id]?.options) as RouteScreenOptions | undefined;

/**
 * Wraps the options that render views so they read the screen's own matches: a `headerTitle`
 * calling `Route.useParams()` gets its route's params.
 */
export function inMatchScope(
  screenOptions: ScreenOptions,
  scope: MatchScope,
  router: AnyRouter | null = null,
): ScreenOptions {
  // sheet-search — begin
  const searched = withHeaderSearch(
    withBarItems(screenOptions, router, scope.matches?.at(-1)?.id),
    router,
    scope.matches,
  );
  // sheet-search — end
  // capabilities — begin
  const options = gateScreenOptions(searched);
  // capabilities — end
  const wrapped = { ...options };
  for (const key of RENDERED_OPTIONS) {
    const render = options[key];
    if (typeof render !== "function") continue;
    wrapped[key] = (props: object) => (
      <MatchScopeProvider value={scope}>{(render as (props: object) => ReactNode)(props)}</MatchScopeProvider>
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
  theme: Theme | undefined = getTheme(),
  // i18n — begin
  t: Translator = getTranslator(),
  // i18n — end
): ScreenOptions {
  const screen = optionsOf(routes, routeId)?.screen;
  if (typeof screen !== "function") return screen ?? {};
  return screen({ params: match?.params ?? {}, loaderData: match?.loaderData, theme, t });
}

/**
 * A screen's options, lowest to highest precedence: the theme's colours, the router's `defaultScreenOptions`, its
 * presentation, the navigator layout's `screenOptions`, then the leaf route's `screen`.
 * `useScreenOptions` applies over these.
 */
export function mergeScreenOptions(
  routes: Record<string, AnyRoute>,
  layoutId: string | undefined,
  matches: readonly AnyRouteMatch[],
  options: {
    modal?: boolean | undefined;
    /** A slot sits on a surface of its own, so the theme's background stays off its screens. */
    slot?: boolean | undefined;
    defaults?: ScreenOptions | undefined;
    router?: AnyRouter;
    theme?: Theme | undefined;
    // i18n — begin
    t?: Translator;
    // i18n — end
  } = {},
): ScreenOptions {
  const leaf = matches.at(-1);
  const own = optionsOf(routes, leaf?.routeId)?.presentation ?? "card";
  // A redirect can present a card route as a modal.
  const presentation = options.modal === true && own === "card" ? "modal" : own;
  const theme = "theme" in options ? options.theme : getTheme();
  // i18n — begin
  const t = options.t ?? getTranslator();
  // i18n — end
  const explicit: ScreenOptions = {
    ...options.defaults,
    ...presentations[presentation],
    ...layoutScreenOptions(routes, layoutId, theme, t),
    ...routeScreen(routes, leaf?.routeId, leaf, theme, t),
  };
  const themed = themeScreenOptions(theme);
  // A sheet keeps its own surface: Liquid Glass on iOS below full height, surfaceContainerLow on Android.
  // On Android the sheet's surfaceContainerLow shows instead, matching its handle area.
  if (presentation === "sheet") delete themed.contentBackgroundColor;
  // An iOS page sheet resolves systemBackground at the elevated level, so in dark mode it stands out from the screen behind.
  if (presentation === "modal" && Platform.OS === "ios") delete themed.contentBackgroundColor;
  if (process.env.NODE_ENV !== "production" && presentation === "fullScreen" && Platform.OS === "ios") {
    warnWithoutWayOut(leaf?.routeId, explicit);
  }
  const merged = {
    ...themed,
    // Only the theme's own background is replaced: a colour set explicitly below is kept, even when it equals the theme's.
    ...(options.slot === true ? { contentBackgroundColor: "transparent" } : {}),
    ...explicit,
  };
  // sheet-search — begin
  // A sheet route's `sheet` option sets its native sheet, over the default half-then-full sheet.
  if (presentation === "sheet") Object.assign(merged, sheetScreenOptions(routes, leaf, options.router ?? null));
  // sheet-search — end
  return inMatchScope(merged, { matches, routeId: leaf?.routeId }, options.router ?? null);
}

const warnedFullScreen = new Set<string>();

/** A `fullScreen` iOS screen has no swipe to close it, so it warns once when its route sets no leading item. */
function warnWithoutWayOut(routeId: string | undefined, options: ScreenOptions) {
  if (routeId === undefined || warnedFullScreen.has(routeId)) return;
  if (options.headerLeftItems !== undefined || options.headerLeft !== undefined || options.headerShown === false)
    return;
  warnedFullScreen.add(routeId);
  console.info(
    `flyck: the fullScreen route ${routeId} sets no headerLeftItems; give it a Close item unless the screen sets one itself.`,
  );
}

/** Sets the options of the native screen rendering the current component. */
export const ScreenOptionsContext = createContext<((options: ScreenOptions) => void) | null>(null);

/**
 * Sets the current screen's options from component state, over the layout's and the route's.
 * Applied in a layout effect, so they show on the first frame.
 */
export function useScreenOptions(options: ScreenOptions): void {
  const setOptions = useContext(ScreenOptionsContext);
  const scope = useMatchScope();
  const router = useContext(RouterContext);
  if (setOptions === null) throw new Error("useScreenOptions must be used inside a flyck screen.");
  useLayoutEffect(() => {
    setOptions(inMatchScope(options, scope, router));
  });
}

/**
 * Whether a slot stack's entry shows the slot's `default.tsx`: its location matches none of the
 * slot's routes. That screen shows no header unless its own options set one.
 */
export function showsSlotDefault(router: AnyFlyck, outlet: string, entry: OutletEntry | undefined) {
  const leaf = (entry?.matches as readonly AnyRouteMatch[] | undefined)?.at(-1);
  return router.outlets.slots.includes(outlet) && leaf !== undefined && isNotFound(leaf);
}

/** A screen's options in its stack: the tabs host and a slot's default screen show no bar of their own. */
export function screenOptions(
  router: AnyFlyck,
  outlet: string,
  layoutId: string | undefined,
  entry: OutletEntry | undefined,
  theme: Theme | undefined = getTheme(),
  // i18n — begin
  t: Translator = getTranslator(),
  // i18n — end
) {
  if (entry?.host === true) return { headerShown: false };
  const matches = entry?.matches as readonly AnyRouteMatch[] | undefined;
  if (matches === undefined) return {};
  const slot = router.outlets.slots.includes(outlet);
  const options = mergeScreenOptions(router.routesById as Record<string, AnyRoute>, layoutId, matches, {
    modal: entry?.modal,
    slot,
    defaults: router.defaultScreenOptions as ScreenOptions,
    router: router as unknown as AnyRouter,
    theme,
    // i18n — begin
    t,
    // i18n — end
  });
  if (!slot) return options;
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
