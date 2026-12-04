import type { NavigatorMap } from "./navigatorMap";

/** Drops a TypeScript extension so the import works without `allowImportingTsExtensions`. */
const importPath = (entry: string) => entry.replace(/\.(tsx?|mts|cts)$/, "");

/**
 * The lines appended to the generated tree: the router type from the app's `getRouter`, and
 * which navigator each layout route renders, so links, hooks and screen options are typed.
 */
export function routeTreeFooter(routerEntry: string, navigators: NavigatorMap): string[] {
  const entries = [...navigators].sort(([a], [b]) => a.localeCompare(b));
  return [
    `import type { getRouter } from '${importPath(routerEntry)}'`,
    `declare module 'nitro-router' {`,
    `  interface Register {`,
    `    router: Awaited<ReturnType<typeof getRouter>>`,
    `  }`,
    `  interface RouteNavigators {`,
    ...entries.map(([id, navigator]) => `    '${id}': '${navigator}'`),
    `  }`,
    `}`,
  ];
}
