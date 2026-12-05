import type { ElementDescriptor } from "../core/compile";
import { classLayers, dependencies, groupsOf, overridableVars, splitClassNames } from "../core/resolve";
import type { StyleTable } from "../core/types";

const table: StyleTable = { classes: {}, root: [], initial: {}, noInherit: [] };
let overridable = new Set<string>();
let cache = new Map<string, RuntimeDescriptor>();

export interface RuntimeDescriptor extends ElementDescriptor {
  groups: string[];
}

/** Adds a front end's build-generated class table. Later tables extend earlier ones. */
export function registerStyleTable(next: StyleTable) {
  Object.assign(table.classes, next.classes);
  table.root.push(...next.root);
  Object.assign(table.initial, next.initial);
  table.noInherit.push(...next.noInherit);
  overridable = overridableVars(table);
  cache = new Map();
}

export const styleTable = (): StyleTable => table;

/** Looks up a class list built at runtime, such as one from `cn()`. */
export function describeClassName(className: string): RuntimeDescriptor {
  let descriptor = cache.get(className);
  if (descriptor === undefined) {
    const names = splitClassNames(className);
    const layers = classLayers(table, names);
    descriptor = { layers, deps: dependencies(layers, table, overridable), groups: groupsOf(names) };
    cache.set(className, descriptor);
  }
  return descriptor;
}
