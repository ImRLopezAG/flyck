import type { NavigatorMap } from "./navigatorMap";
import type { ResolvedFooter } from "./registry";

/** Drops a TypeScript extension so the import works without `allowImportingTsExtensions`. */
export const importPath = (entry: string) => entry.replace(/\.(tsx?|mts|cts)$/, "");

/** Type-only lines that check each route's platform variants agree. */
export interface VariantChecks {
  imports: string[];
  members: string[];
}

/**
 * The lines appended to the generated tree: the router type from the app's `getRouter`, which
 * navigator each layout route renders, so links, hooks and screen options are typed, and the
 * check that each route's `.ios` and `.android` files agree. With `themeEntry`, the app's
 * `src/theme.ts` is registered too, so `useTheme().tokens` is typed. Installed packages add
 * their own imports and `Register` keys after the core ones, sorted by package name.
 */
export function routeTreeFooter(
  routerEntry: string,
  navigators: NavigatorMap,
  variants: VariantChecks = { imports: [], members: [] },
  slots: string[] = [],
  themeEntry?: string,
  contributions: readonly ResolvedFooter[] = [],
): string[] {
  const entries = [...navigators].sort(([a], [b]) => a.localeCompare(b));
  const variantLines =
    variants.members.length === 0 ? [] : [`  interface PlatformVariants {`, ...variants.members, `  }`];
  return [
    `import type { getRouter } from '${importPath(routerEntry)}'`,
    ...(variants.members.length === 0 ? [] : [`import type { VariantsAgree } from 'flyck'`]),
    ...(themeEntry === undefined ? [] : [`import type theme from '${importPath(themeEntry)}'`]),
    ...contributions.flatMap((contribution) => contribution.imports),
    ...variants.imports,
    `declare module 'flyck' {`,
    `  interface Register {`,
    `    router: Awaited<ReturnType<typeof getRouter>>`,
    ...(themeEntry === undefined ? [] : [`    theme: typeof theme`]),
    ...contributions.flatMap((contribution) =>
      Object.entries(contribution.register).map(([key, type]) => `    ${key}: ${type}`),
    ),
    `  }`,
    `  interface RouteNavigators {`,
    ...entries.map(([id, navigator]) => `    '${id === "/__root" ? "__root__" : id}': '${navigator}'`),
    `  }`,
    ...variantLines,
    ...(slots.length === 0 ? [] : [`  interface RouteSlots {`, ...slots, `  }`]),
    `}`,
  ];
}
