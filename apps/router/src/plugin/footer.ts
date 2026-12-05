import type { NavigatorMap } from "./navigatorMap";

/** Drops a TypeScript extension so the import works without `allowImportingTsExtensions`. */
const importPath = (entry: string) => entry.replace(/\.(tsx?|mts|cts)$/, "");

/** Type-only lines that check each route's platform variants agree. */
export interface VariantChecks {
  imports: string[];
  members: string[];
}

/**
 * The lines appended to the generated tree: the router type from the app's `getRouter`, which
 * navigator each layout route renders, so links, hooks and screen options are typed, and the
 * check that each route's `.ios` and `.android` files agree. With `themeEntry`, the app's
 * `src/theme.ts` is registered too, so `useTheme().tokens` is typed. `__root`'s `auth` option is
 * registered as `auth`, so `context.auth.user` is typed.
 */
export function routeTreeFooter(
  routerEntry: string,
  navigators: NavigatorMap,
  variants: VariantChecks = { imports: [], members: [] },
  slots: string[] = [],
  themeEntry?: string,
  // flags — begin
  flagsEntry?: string,
  // flags — end
  // i18n — begin
  locales?: readonly string[],
  // i18n — end
): string[] {
  const entries = [...navigators].sort(([a], [b]) => a.localeCompare(b));
  const variantLines =
    variants.members.length === 0 ? [] : [`  interface PlatformVariants {`, ...variants.members, `  }`];
  return [
    `import type { getRouter } from '${importPath(routerEntry)}'`,
    `import type { RootAuth } from 'nitro-router'`, // followups
    ...(variants.members.length === 0 ? [] : [`import type { VariantsAgree } from 'nitro-router'`]),
    ...(themeEntry === undefined ? [] : [`import type theme from '${importPath(themeEntry)}'`]),
    // flags — begin
    ...(flagsEntry === undefined ? [] : [`import type flags from '${importPath(flagsEntry)}'`]),
    // flags — end
    ...variants.imports,
    `declare module 'nitro-router' {`,
    `  interface Register {`,
    `    router: Awaited<ReturnType<typeof getRouter>>`,
    // followups: `__root`'s `auth` option types `context.auth` with no app `declare module` (R50).
    `    auth: RootAuth<typeof rootRouteImport>`,
    ...(themeEntry === undefined ? [] : [`    theme: typeof theme`]),
    // flags — begin
    ...(flagsEntry === undefined ? [] : [`    flags: typeof flags`]),
    // flags — end
    // i18n — begin
    ...(locales === undefined ? [] : [`    locales: readonly [${locales.map((locale) => `'${locale}'`).join(", ")}]`]),
    // i18n — end
    // notifications-routing — begin
    // `toast.variant` reads its names and props from `__root`'s `toast` config.
    `    toastRoot: typeof rootRouteImport`,
    // notifications-routing — end
    `  }`,
    `  interface RouteNavigators {`,
    ...entries.map(([id, navigator]) => `    '${id}': '${navigator}'`),
    `  }`,
    ...variantLines,
    ...(slots.length === 0 ? [] : [`  interface RouteSlots {`, ...slots, `  }`]),
    `}`,
  ];
}
