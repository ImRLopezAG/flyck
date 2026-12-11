import type { AnyRouteMatch } from "@tanstack/router-core";
import {
  processColor,
  registerView,
  useRootContext,
  View,
  viewPropsSetters,
  type SharedViewProps,
} from "nitro-ui-renderer";
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { getTranslator, useOptionalTheme } from "../extensions/presentation";
import { useMatchScope } from "../router/context";
import type { AnyFlyck } from "../router/createRouter";
import { useRouter } from "../router/hooks";
import type { DrawerHost, DrawerHostItem, DrawerHostType } from "../specs/DrawerHost.nitro";
import {
  badgeText,
  showsDrawerNavigationIcon,
  flattenDrawer,
  selectedDrawerItem,
  type DrawerItem,
  type DrawerOption,
} from "./drawerOptions";
// From @react-navigation/core, as nitro-ui-navigation re-exports them, so this module needs no native code.
import { useNavigation, useRoute } from "@react-navigation/core";
import { loadHybrid } from "./hybrid";
import { useIsFocused } from "./screenEvents";

interface NativeDrawerProps extends SharedViewProps {
  host: DrawerHost;
  sections: string[];
  items: DrawerHostItem[];
  selectedId: string;
  title: string;
  drawerType: DrawerHostType;
  drawerWidth: number;
  swipeEnabled: boolean;
  tintColor: number;
  navigationIcon: boolean;
  onSelect: (id: string) => void;
  onOpenChange: (open: boolean) => void;
  onContentInsetChange: (left: number, right: number) => void;
}

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    FlyckDrawer: { view: DrawerHost; props: NativeDrawerProps };
  }
}

const set =
  <K extends keyof NativeDrawerProps & keyof DrawerHost>(key: K) =>
  (view: DrawerHost, value: NativeDrawerProps[K]) => {
    (view as unknown as Record<string, unknown>)[key] = value;
  };

const drawerSetters = () => ({
  ...viewPropsSetters,
  sections: set("sections"),
  items: set("items"),
  selectedId: set("selectedId"),
  title: set("title"),
  drawerType: set("drawerType"),
  drawerWidth: set("drawerWidth"),
  swipeEnabled: set("swipeEnabled"),
  tintColor: set("tintColor"),
  navigationIcon: set("navigationIcon"),
  onSelect: set("onSelect"),
  onOpenChange: set("onOpenChange"),
  onContentInsetChange: set("onContentInsetChange"),
});

// Pure, like the context below, so an app whose route tree has no drawer layout drops this module.
const NativeDrawer = /* @__PURE__ */ registerView(
  "FlyckDrawer",
  (props) => props.host,
  /* @__PURE__ */ drawerSetters() as never,
);

/** What a screen inside a drawer layout can do with its drawer. */
export interface DrawerControls {
  /** Opens the modal drawer, or shows the docked list again. */
  open: () => void;
  /** Closes the modal drawer, or hides the docked list. */
  close: () => void;
  /** Opens the drawer when it is closed, and closes it when it is open. */
  toggle: () => void;
  /** Whether the modal drawer is open, or the docked list shown. */
  isOpen: boolean;
  /** Whether the list is docked beside the content (a sidebar), rather than opening over it. */
  isDocked: boolean;
}

const DrawerContext = /* @__PURE__ */ createContext<DrawerControls | undefined>(undefined);

/**
 * The drawer of the nearest `navigator: "drawer"` layout above this screen.
 * @throws Outside a drawer layout.
 */
export function useDrawer(): DrawerControls {
  const controls = useContext(DrawerContext);
  if (controls === undefined) throw new Error('useDrawer must be used inside a navigator: "drawer" layout.');
  return controls;
}

/** What device tests read from a mounted drawer, through `flyck/internal`. */
export interface DrawerSnapshot {
  layoutId: string;
  /** The selected item's id, as the native list shows it. */
  selectedId: string;
  /** Every item's id, in list order. */
  itemIds: string[];
  /** Read from the native drawer. */
  isOpen: boolean;
  isDocked: boolean;
  /** Android: whether the screen's top app bar shows the drawer's navigation icon, read from the native bar. */
  navigationIconShown: boolean;
  /**
   * The open modal panel's frame and the window's size in points, `[x, y, width, height,
   * windowWidth, windowHeight]`; zeros while none is on screen. Read from the native panel.
   */
  panelFrame: number[];
  focused: boolean;
  controls: DrawerControls;
  /** Picks an item as a tap on its row does. */
  select: (id: string) => void;
}

interface MountedDrawer {
  controls: () => DrawerControls;
  focused: () => boolean;
  snapshot: () => DrawerSnapshot;
}

/** Mounted drawers, newest last. */
const mounted: MountedDrawer[] = [];

/** @internal The mounted drawers, newest last. */
export const drawerSnapshots = (): DrawerSnapshot[] => mounted.map((drawer) => drawer.snapshot());

function focusedDrawer() {
  for (let index = mounted.length - 1; index >= 0; index--) {
    if (mounted[index]!.focused()) return mounted[index]!.controls();
  }
  return mounted.at(-1)?.controls();
}

/**
 * Opens the drawer of the focused screen, for code outside React such as a header item's
 * `onPress`. It does nothing when no drawer is on screen.
 */
export const openDrawer = () => focusedDrawer()?.open();
/** Closes the drawer of the focused screen. */
export const closeDrawer = () => focusedDrawer()?.close();
/** Toggles the drawer of the focused screen. */
export const toggleDrawer = () => focusedDrawer()?.toggle();

/** A header item that toggles the drawer: a sidebar glyph on iOS and the Material menu glyph on Android. */
export function drawerToggleItem(title = "Menu") {
  return {
    title,
    ios: { icon: "sidebar.leading" },
    android: { icon: "flyck_symbol_menu" },
    onPress: () => {
      toggleDrawer();
    },
  };
}

function themeTint(theme: ReturnType<typeof useOptionalTheme>): number {
  const primary = (theme as { colors?: { primary?: unknown } } | undefined)?.colors?.primary;
  if (primary === undefined) return -1;
  const value = processColor(primary as never);
  return typeof value === "number" ? value : -1;
}

/**
 * A drawer layout's native drawer, around the layout's child route. Rendered in place of the
 * layout's `<Outlet />`, inside the screen of each child route.
 */
export function DrawerNavigator({ layoutId, children }: { layoutId: string; children: ReactNode }) {
  const router = useRouter() as AnyFlyck;
  const scope = useMatchScope();
  const theme = useOptionalTheme();
  const parent = useRootContext();
  const focused = useIsFocused();
  const [host] = useState(() => loadHybrid<DrawerHost>("DrawerHost"));
  const [isOpen, setOpen] = useState(false);
  const [inset, setInset] = useState({ left: 0, right: 0 });
  const navigation = useNavigation<{ getState(): { routes: readonly { key: string }[] } }>();
  const screenRoute = useRoute();

  const option = (router.routesById as Record<string, { options: { drawer?: DrawerOption } }>)[layoutId]?.options
    .drawer;
  const options = typeof option === "function" ? option({ t: getTranslator() }) : (option ?? {});
  const { sections, items } = flattenDrawer(options);
  const leaf = scope.matches?.at(-1) as AnyRouteMatch | undefined;
  const resolve = (item: DrawerItem) => {
    try {
      return router.buildLocation({ to: item.to, params: item.params ?? leaf?.params ?? {} } as never).pathname;
    } catch {
      return undefined;
    }
  };
  const selectedId =
    options.selected ??
    (leaf === undefined
      ? ""
      : selectedDrawerItem(
          items,
          { pathname: leaf.pathname, search: (leaf.search ?? {}) as Record<string, unknown> },
          resolve,
        ));
  const nativeItems: DrawerHostItem[] = items.map(({ id, section, item }) => ({
    id,
    title: item.title,
    iosIcon: item.icon?.ios,
    androidIcon: item.icon?.android,
    badge: badgeText(item.badge),
    accessibilityLabel: item.accessibilityLabel ?? "",
    section,
  }));

  const latest = useRef({ items, router, selectedId });
  latest.current = { items, router, selectedId };
  const onSelect = useMemo(
    () => (id: string) => {
      const entry = latest.current.items.find((candidate) => candidate.id === id)?.item;
      if (entry === undefined) return;
      if (entry.onPress !== undefined) {
        entry.onPress();
        return;
      }
      if (entry.to === undefined) return;
      void latest.current.router.navigate({
        to: entry.to,
        params: entry.params,
        search: entry.search ?? {},
        replace: true,
      } as never);
    },
    [],
  );

  // A report of the same inset, as on each layout pass, keeps the state, so useDrawer() readers stay put.
  const onContentInsetChange = useMemo(
    () => (left: number, right: number) =>
      setInset((current) => (current.left === left && current.right === right ? current : { left, right })),
    [],
  );

  useLayoutEffect(() => {
    if (host === undefined || parent === undefined) return;
    host.attachTo(parent);
    return () => host.removeFromParent();
  }, [host, parent]);

  const controls = useMemo<DrawerControls>(
    () => ({
      open: () => host?.open(true),
      close: () => host?.close(true),
      toggle: () => (host?.isOpen ? host.close(true) : host?.open(true)),
      isOpen,
      isDocked: inset.left > 0 || inset.right > 0,
    }),
    [host, isOpen, inset],
  );
  const controlsRef = useRef(controls);
  controlsRef.current = controls;
  const focusedRef = useRef(focused);
  focusedRef.current = focused;
  useEffect(() => {
    const entry: MountedDrawer = {
      controls: () => controlsRef.current,
      focused: () => focusedRef.current,
      snapshot: () => ({
        layoutId,
        selectedId: latest.current.selectedId,
        itemIds: latest.current.items.map((item) => item.id),
        isOpen: host?.isOpen ?? false,
        isDocked: controlsRef.current.isDocked,
        navigationIconShown: host?.navigationIconShown ?? false,
        panelFrame: host?.panelFrame ?? [0, 0, 0, 0, 0, 0],
        focused: focusedRef.current,
        controls: controlsRef.current,
        select: onSelect,
      }),
    };
    mounted.push(entry);
    return () => {
      mounted.splice(mounted.indexOf(entry), 1);
    };
  }, [layoutId, host, onSelect]);

  const content = <View layout={{ flex: 1, marginLeft: inset.left, marginRight: inset.right }}>{children}</View>;
  if (host === undefined) {
    return <DrawerContext.Provider value={controls}>{content}</DrawerContext.Provider>;
  }
  return (
    <DrawerContext.Provider value={controls}>
      <NativeDrawer
        host={host}
        layout={{ flex: 1 }}
        sections={sections}
        items={nativeItems}
        selectedId={selectedId}
        title={options.title ?? ""}
        drawerType={options.type ?? "automatic"}
        drawerWidth={options.width ?? 300}
        // Only the focused screen's edge opens it: the drawer sits on the window over every screen.
        swipeEnabled={(options.swipeEnabled ?? true) && focused}
        navigationIcon={showsDrawerNavigationIcon(options, {
          isRoot: navigation.getState().routes[0]?.key === screenRoute.key,
          ownsLeading: hasLeadingItems(router, leaf),
        })}
        tintColor={themeTint(theme)}
        onSelect={onSelect}
        onOpenChange={setOpen}
        onContentInsetChange={onContentInsetChange}
      >
        {content}
      </NativeDrawer>
    </DrawerContext.Provider>
  );
}

/** Whether the leaf route's screen sets its own leading bar items. */
function hasLeadingItems(router: AnyFlyck, leaf: AnyRouteMatch | undefined): boolean {
  const routes = router.routesById as Record<string, { options: { screen?: unknown } }>;
  const screen = leaf === undefined ? undefined : routes[leaf.routeId]?.options.screen;
  const options = (typeof screen === "function" ? undefined : screen) as { headerLeftItems?: unknown } | undefined;
  return options?.headerLeftItems !== undefined;
}
