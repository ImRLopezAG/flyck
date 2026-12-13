import type { Translator } from "../router/translator";
/** An icon per platform: an SF Symbol on iOS, a drawable resource name on Android. */
export interface DrawerIcon {
  ios?: string;
  android?: string;
}

/** One destination in a drawer's list. */
export interface DrawerItem {
  /** Names the item for `selected` and `onSelect`. Defaults to its `title`. */
  id?: string;
  title: string;
  icon?: DrawerIcon;
  /** An unread count or a short label at the row's trailing edge. 0 and "" show none. */
  badge?: number | string;
  /** Where the item goes. Picking it replaces the current screen, and the item shows selected while the screen is there. */
  to?: string;
  params?: Record<string, unknown>;
  /** Search params the location must have for the item to show selected. */
  search?: Record<string, unknown>;
  /** Runs in place of navigating, such as an item that opens a sheet. */
  onPress?: () => void;
  /** Read by screen readers in place of the title and badge. */
  accessibilityLabel?: string;
}

/** A group of items, with an optional header. */
export interface DrawerSection {
  title?: string;
  items: readonly DrawerItem[];
}

/**
 * A `navigator: "drawer"` layout's drawer. Its child routes render as the drawer's content, and
 * its items are links into them.
 */
export interface DrawerOptions {
  /** Shown above the list. */
  title?: string;
  /** Items in one section without a header, before `sections`. */
  items?: readonly DrawerItem[];
  sections?: readonly DrawerSection[];
  /**
   * `automatic` docks the list beside the content where both fit (a regular-width iOS window at
   * least `width + 480` points wide, an Android window of Material's expanded width, 840dp) and
   * opens it over the content elsewhere. `modal` and `permanent` pick one everywhere.
   */
  type?: "automatic" | "modal" | "permanent";
  /** The list's width, in points. Defaults to 300. */
  width?: number;
  /** Whether an edge swipe opens the modal drawer. Defaults to true. */
  swipeEnabled?: boolean;
  /** The selected item's id, in place of the one that matches the location. */
  selected?: string;
  /**
   * Android: whether the first screen of the layout's stack shows the Material menu glyph as the
   * navigation icon of its top app bar, opening the modal drawer. It is left out while the list
   * is docked, on screens that can go back, and when the route sets `headerLeftItems`.
   * Defaults to true.
   */
  navigationIcon?: boolean;
}

/**
 * What a drawer layout's `drawer` option can be: options, or a function re-run as the router
 * invalidates and as the locale changes. Like `screen`, the function receives `{ t }`, the
 * translator, so `@flyck/i18n` extracts and translates its titles.
 */
export type DrawerOption = DrawerOptions | ((args: { t: Translator }) => DrawerOptions);

/** An item with its section and resolved id, in list order. */
export interface FlatDrawerItem {
  id: string;
  section: number;
  item: DrawerItem;
}

/** The section titles and every item, in the order the list shows them. */
export function flattenDrawer(options: DrawerOptions): { sections: string[]; items: FlatDrawerItem[] } {
  const groups: DrawerSection[] = [
    ...(options.items === undefined ? [] : [{ items: options.items }]),
    ...(options.sections ?? []),
  ];
  const seen = new Set<string>();
  const items: FlatDrawerItem[] = [];
  groups.forEach((group, section) => {
    for (const item of group.items) {
      const id = item.id ?? item.title;
      if (seen.has(id)) {
        throw new Error(`Drawer item ids must be unique; "${id}" is used twice. Give one of them an id.`);
      }
      seen.add(id);
      items.push({ id, section, item });
    }
  });
  return { sections: groups.map((group) => group.title ?? ""), items };
}

/** A badge as the list shows it: nothing for 0 or an empty string. */
export const badgeText = (badge: DrawerItem["badge"]) =>
  badge === undefined || badge === 0 || badge === "" ? "" : String(badge);

const isSearchScalar = (value: unknown) =>
  typeof value === "string" || typeof value === "number" || typeof value === "boolean" || typeof value === "bigint";

const sameValue = (a: unknown, b: unknown) =>
  a === b || (isSearchScalar(a) && isSearchScalar(b) && String(a) === String(b));

/**
 * The item a location shows selected: among the items whose `to` resolves to the location's
 * path and whose every `search` param the location has, the one with the most search params.
 * `resolve` turns an item into the pathname it links to.
 */
export function selectedDrawerItem(
  items: readonly FlatDrawerItem[],
  location: { pathname: string; search: Record<string, unknown> },
  resolve: (item: DrawerItem) => string | undefined,
): string {
  let best = "";
  let bestScore = -1;
  for (const { id, item } of items) {
    if (item.to === undefined) continue;
    const pathname = resolve(item);
    if (pathname === undefined || trim(pathname) !== trim(location.pathname)) continue;
    const wanted = Object.entries(item.search ?? {});
    if (!wanted.every(([key, value]) => sameValue(location.search[key], value))) continue;
    if (wanted.length > bestScore) {
      best = id;
      bestScore = wanted.length;
    }
  }
  return best;
}

const trim = (pathname: string) => (pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname);

/**
 * Whether the drawer's screen gets the Android navigation icon: on the stack's first screen,
 * unless the layout opts out or the screen's own leading items take the bar's start.
 */
export function showsDrawerNavigationIcon(
  options: Pick<DrawerOptions, "navigationIcon">,
  screen: { isRoot: boolean; ownsLeading: boolean },
): boolean {
  return (options.navigationIcon ?? true) && screen.isRoot && !screen.ownsLeading;
}
