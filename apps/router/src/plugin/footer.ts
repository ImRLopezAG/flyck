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
 * check that each route's `.ios` and `.android` files agree.
 */
export function routeTreeFooter(
  routerEntry: string,
  navigators: NavigatorMap,
  variants: VariantChecks = { imports: [], members: [] },
  slots: string[] = [],
): string[] {
  const entries = [...navigators].sort(([a], [b]) => a.localeCompare(b));
  const variantLines =
    variants.members.length === 0 ? [] : [`  interface PlatformVariants {`, ...variants.members, `  }`];
  return [
    `import type { getRouter } from '${importPath(routerEntry)}'`,
    ...(variants.members.length === 0 ? [] : [`import type { VariantsAgree } from 'nitro-router'`]),
    ...variants.imports,
    `declare module 'nitro-router' {`,
    `  interface Register {`,
    `    router: Awaited<ReturnType<typeof getRouter>>`,
    `  }`,
    `  interface RouteNavigators {`,
    ...entries.map(([id, navigator]) => `    '${id}': '${navigator}'`),
    `  }`,
    ...variantLines,
    ...(slots.length === 0 ? [] : [`  interface RouteSlots {`, ...slots, `  }`]),
    `}`,
  ];
}
