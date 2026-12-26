import type { AnyRouteMatch, AnyRouter } from "@tanstack/router-core";
import type { ScreenOptions } from "../router/augment";
// i18n — begin
import { getTranslator } from "../extensions/presentation";
// i18n — end

/** Translates a source-language message. */
export type SearchTranslate = (message: string, values?: Record<string, string | number>) => string;

/** One scope of a header search bar: a segment of the iOS scope bar, a filter chip on Android. */
export interface HeaderSearchScope {
  /** Written to the scope's search param when picked. */
  value: string;
  title: string;
}

/**
 * A native search bar in a stack screen's header, bound both ways to the route's search params:
 * a `UISearchController` with a scope bar on iOS, a Material 3 search field with filter chips on
 * Android.
 */
// followups — begin
/**
 * A search param of a route, typed like `Link`'s `search`: a key of the route's validated search
 * params. Without a known route (`any`) it is any string.
 */
export type SearchParam<TSearch = any> = keyof TSearch & string;
// followups — end

export interface HeaderSearchOptions<TSearch = any> {
  /** The search param holding the text, such as `q`, so `myapp://notes?q=milk` opens with it filled in. */
  param: SearchParam<TSearch>;
  /** Shown in the empty field: a string, or a function of `{ t }` for a translated one. */
  placeholder?: string | ((args: { t: SearchTranslate }) => string);
  /**
   * iOS: whether the bar slides away as the content scrolls up.
   * @defaultValue true
   */
  hideWhenScrolling?: boolean;
  /** The scopes and the search param holding the picked one's `value`. The first is picked when the param is empty. */
  scopes?: { param: SearchParam<TSearch>; items: readonly HeaderSearchScope[] };
  /**
   * Whether the field takes focus when the screen first shows.
   * @defaultValue false
   */
  autoFocus?: boolean;
  /**
   * How long typing pauses before the text is written to the URL.
   * @defaultValue 300
   */
  debounceMs?: number;
}

/** Stack screen options that show a native search bar. */
export interface HeaderSearchScreenOptions<TSearch = any> {
  headerSearch?: HeaderSearchOptions<TSearch>;
}

const DEFAULT_DEBOUNCE_MS = 300;

/** Pending text writes per screen, keyed by its leaf match, so the latest keystroke wins. */
const pendingWrites = new Map<string, { timer: ReturnType<typeof setTimeout>; text: string }>();

/** Drops a screen's unwritten search text, so a screen that goes away does not navigate back to itself. */
/** Trailing slashes differ between an index route's match (`/search/`) and the location (`/search`). */
const trimSlash = (pathname: string) => (pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname);

/** Whether `leaf` is still the screen the router shows: the same route at the same path. */
function isCurrentScreen(router: AnyRouter, leaf: AnyRouteMatch): boolean {
  const current = router.state.matches.at(-1);
  return current?.routeId === leaf.routeId && trimSlash(router.state.location.pathname) === trimSlash(leaf.pathname);
}

export function cancelHeaderSearchWrite(screenKey: string | undefined): void {
  if (screenKey === undefined) return;
  clearTimeout(pendingWrites.get(screenKey)?.timer);
  pendingWrites.delete(screenKey);
}

/** Writes search params onto the screen's own location, replacing the history entry. */
function writeSearch(router: AnyRouter, leaf: AnyRouteMatch, changes: Record<string, string | undefined>) {
  // The latest location's search, so a scope pick right after typing keeps the typed text.
  const current =
    trimSlash(router.state.location.pathname) === trimSlash(leaf.pathname) ? router.state.location.search : leaf.search;
  const search: Record<string, unknown> = { ...(current as Record<string, unknown>) };
  for (const [key, value] of Object.entries(changes)) {
    if (value === undefined || value === "") delete search[key];
    else search[key] = value;
  }
  void router.navigate({ to: leaf.pathname, search, replace: true } as never);
}

/**
 * `headerSearch` as the native search bar's options: the text and scope come from the leaf's
 * search params, and edits go back to them, typing after a pause and scope picks at once.
 */
export function withHeaderSearch(
  options: ScreenOptions,
  router: AnyRouter | null,
  matches: readonly AnyRouteMatch[] | undefined,
): ScreenOptions {
  const search = options.headerSearch as HeaderSearchOptions | undefined;
  if (search === undefined) return options;
  const { headerSearch: _search, ...rest } = options;
  const leaf = matches?.at(-1);
  const params = (leaf?.search ?? {}) as Record<string, unknown>;
  const items = search.scopes?.items ?? [];
  const text = params[search.param];
  const scopeIndex = Math.max(
    0,
    items.findIndex((item) => item.value === params[search.scopes?.param ?? ""]),
  );
  const placeholder =
    typeof search.placeholder === "function" ? search.placeholder({ t: getTranslator() }) : (search.placeholder ?? "");
  const key = leaf?.id ?? "";
  return {
    ...rest,
    headerSearch: {
      placeholder,
      hideWhenScrolling: search.hideWhenScrolling ?? true,
      scopes: items.map((item) => item.title),
      autoFocus: search.autoFocus ?? false,
    },
    // While typing waits to be written, the field keeps what was typed rather than the older param.
    headerSearchText:
      pendingWrites.get(key)?.text ?? (typeof text === "string" ? text : typeof text === "number" ? String(text) : ""),
    ...(items.length === 0 ? {} : { headerSearchScopeIndex: scopeIndex }),
    onHeaderSearchTextChange: (next: string) => {
      if (router === null || leaf === undefined) return;
      clearTimeout(pendingWrites.get(key)?.timer);
      const write = () => {
        pendingWrites.delete(key);
        // Typing on a screen that is no longer current must not bring it back.
        if (!isCurrentScreen(router, leaf)) return;
        writeSearch(router, leaf, { [search.param]: next });
      };
      const delay = search.debounceMs ?? DEFAULT_DEBOUNCE_MS;
      if (delay <= 0) write();
      else pendingWrites.set(key, { timer: setTimeout(write, delay), text: next });
    },
    onHeaderSearchScopeChange: (index: number) => {
      const scope = items[index];
      if (router === null || leaf === undefined || scope === undefined || search.scopes === undefined) return;
      writeSearch(router, leaf, { [search.scopes.param]: scope.value });
    },
  };
}
