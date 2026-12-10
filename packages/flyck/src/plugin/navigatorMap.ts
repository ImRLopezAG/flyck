import { readFileSync } from "node:fs";
import { parseAst } from "rolldown/parseAst";
import type { NavigatorKind } from "../router/augment";

/** Route id → the navigator that layout route renders. */
export type NavigatorMap = Map<string, NavigatorKind>;

const KINDS: readonly string[] = ["stack", "tabs", "split", "drawer"];

type Node = { type: string; [key: string]: unknown };

/** Route constructors called with the route's options directly: `createRootRoute({ … })`. */
const DIRECT = new Set(["createRootRoute", "createRoute"]);
/** Route constructors whose returned function takes the options: `createFileRoute("/a")({ … })`. */
const CURRIED = new Set(["createFileRoute", "createRootRouteWithContext", "createLazyFileRoute"]);

const calleeName = (node: unknown) => {
  const callee = node as Node & { name?: string };
  return callee?.type === "Identifier" ? callee.name : undefined;
};

/**
 * The properties of the options object a route file passes to its route constructor. Only these
 * are the route's options; a `navigator` destructured or set anywhere else in the file is not.
 */
export function* routeOptionProperties(program: unknown): Generator<Node> {
  for (const node of nodes(program)) {
    if (node.type !== "CallExpression") continue;
    const callee = node.callee as Node;
    const isRouteCall =
      DIRECT.has(calleeName(callee) ?? "") ||
      (callee?.type === "CallExpression" && CURRIED.has(calleeName((callee as Node).callee) ?? ""));
    const options = (node.arguments as Node[] | undefined)?.[0];
    if (!isRouteCall || options?.type !== "ObjectExpression") continue;
    for (const property of (options.properties as Node[] | undefined) ?? []) {
      if (property.type === "Property") yield property;
    }
  }
}

function* nodes(node: unknown): Generator<Node> {
  if (Array.isArray(node)) {
    for (const child of node) yield* nodes(child);
    return;
  }
  if (typeof node !== "object" || node === null) return;
  const current = node as Node;
  if (typeof current.type === "string") yield current;
  for (const [key, value] of Object.entries(current)) {
    if (key !== "type" && typeof value === "object") yield* nodes(value);
  }
}

/**
 * Reads a route file's `navigator` option. It must be a string literal, because the tree's
 * types are generated from it; anything else fails generation naming the file.
 */
export function readNavigator(file: string, code = readFileSync(file, "utf8")): NavigatorKind | undefined {
  if (!code.includes("navigator")) return undefined;
  const program = parseAst(code, { lang: file.endsWith("x") ? "tsx" : "ts" }, file);
  for (const property of routeOptionProperties(program.body)) {
    const key = property.key as Node & { name?: string; value?: unknown };
    if (key.name !== "navigator" && key.value !== "navigator") continue;
    const value = property.value as Node & { value?: unknown };
    if (value.type === "Literal" && typeof value.value === "string" && KINDS.includes(value.value)) {
      return value.value as NavigatorKind;
    }
    throw new Error(
      `${file}: "navigator" must be the string literal "stack", "tabs", "split" or "drawer", so the route tree can be typed.`,
    );
  }
  return undefined;
}

/**
 * Reads a route file's `accessory` option, the slot a tabs layout shows above its tab bar. It
 * must be a string literal, because generation checks it against the layout's slots.
 */
export function readAccessory(file: string, code = readFileSync(file, "utf8")): string | undefined {
  if (!code.includes("accessory")) return undefined;
  const program = parseAst(code, { lang: file.endsWith("x") ? "tsx" : "ts" }, file);
  for (const property of routeOptionProperties(program.body)) {
    const key = property.key as Node & { name?: string; value?: unknown };
    if (key.name !== "accessory" && key.value !== "accessory") continue;
    const value = property.value as Node & { value?: unknown };
    if (value.type === "Literal" && typeof value.value === "string") return value.value;
    throw new Error(`${file}: "accessory" must be a string literal naming one of the layout's slots.`);
  }
  return undefined;
}

/**
 * Fails generation for an `accessory` that is not on a tabs layout, or that names a slot the
 * layout does not have.
 */
export function checkAccessories(
  routesByFile: Map<string, { routeId: string }>,
  navigators: NavigatorMap,
  slots: readonly { layoutId: string; name: string }[],
) {
  for (const [file, { routeId }] of routesByFile) {
    const accessory = readAccessory(file);
    if (accessory === undefined) continue;
    if (navigators.get(routeId) !== "tabs") {
      throw new Error(`${file}: "accessory" needs navigator: "tabs"; only a tab bar has an accessory.`);
    }
    const layoutId = routeId === "/__root" ? "__root__" : routeId;
    const own = slots.filter((slot) => slot.layoutId === layoutId).map((slot) => slot.name);
    if (!own.includes(accessory)) {
      const known = own.length === 0 ? "it has no slots" : `its slots are ${own.map((name) => `"${name}"`).join(", ")}`;
      throw new Error(
        `${file}: accessory "${accessory}" is not a slot of this layout; ${known}. Add an @${accessory} folder next to the layout file.`,
      );
    }
  }
}

/** The nearest route id above `routeId` among `ids`. */
function parentOf(routeId: string, ids: ReadonlySet<string>) {
  let current = routeId;
  while (current.includes("/")) {
    current = current.slice(0, current.lastIndexOf("/"));
    if (ids.has(current)) return current;
  }
  return undefined;
}

/**
 * The navigator map for every route file the generator found. A tab without its own
 * `navigator` shows its screens in a stack, so it is recorded as one.
 */
export function navigatorMap(routesByFile: Map<string, { routeId: string }>): NavigatorMap {
  const map: NavigatorMap = new Map();
  for (const [file, { routeId }] of routesByFile) {
    const navigator = readNavigator(file);
    if (navigator !== undefined) map.set(routeId, navigator);
  }
  const ids = new Set([...routesByFile.values()].map(({ routeId }) => routeId));
  for (const id of ids) {
    if (map.has(id)) continue;
    const parent = parentOf(id, ids);
    if (parent !== undefined && map.get(parent) === "tabs") map.set(id, "stack");
  }
  return map;
}
