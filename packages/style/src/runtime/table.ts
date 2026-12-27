import type { ElementDescriptor } from "../core/compile";
import {
  classLayers,
  dependencies,
  groupsOf,
  isRuntimeVariable,
  overridableVars,
  splitClassNames,
} from "../core/resolve";
import type { Layer, StyleTable } from "../core/types";
import { bumpSourceGeneration } from "./sources";

const table: StyleTable = { classes: Object.create(null), root: [], initial: Object.create(null), noInherit: [] };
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
  if (next.runtime !== undefined) table.runtime = [...new Set([...(table.runtime ?? []), ...next.runtime])];
  overridable = overridableVars(table);
  cache = new Map();
}

export const styleTable = (): StyleTable => table;

/** Custom property values per colour scheme; `all` holds in both. */
export interface RootVariables {
  all?: Readonly<Record<string, string>>;
  light?: Readonly<Record<string, string>>;
  dark?: Readonly<Record<string, string>>;
}

// After every build-time layer, so runtime values win over the stylesheet's fallbacks.
const RUNTIME_ORDER = Number.MAX_SAFE_INTEGER / 2;
const runtimeLayers = new Map<string, Layer[]>();
/** Keys whose values include a variable the build treated as constant. */
const overridingKeys = new Set<string>();

/**
 * Whether a value set at runtime replaces a variable the build resolved ahead, so styles the compiler
 * worked out (such as colour pairs) must be resolved again against the live table.
 */
export const buildValuesOverridden = () => overridingKeys.size > 0;
const warned = new Set<string>();

/** Warns once per variable that classes compiled at build time do not follow a runtime value of it. */
function warnStatic(variables: RootVariables) {
  for (const values of [variables.all, variables.light, variables.dark]) {
    for (const name of Object.keys(values ?? {})) {
      if (warned.has(name) || isRuntimeVariable(name, table.runtime)) continue;
      warned.add(name);
      console.warn(
        `@flyck/style: setRootVariables set ${name}, but classes reading it compiled to constants and keep its build-time value. ` +
          `List it in the style plugin's runtimeVariables option, or name it --color-*.`,
      );
    }
  }
}

/**
 * Sets `:root` custom properties from JavaScript, under `key`, replacing that key's earlier values, or
 * clears them with `undefined`. Views whose styles read them re-render, so values resolved at runtime,
 * such as native system colours, reach classes compiled at build time. Only classes reading a runtime
 * variable follow them: a `--color-*` one or one listed in the style plugin's `runtimeVariables` option.
 * Classes reading any other root variable compile to constants.
 */
export function setRootVariables(key: string, variables: RootVariables | undefined) {
  const previous = runtimeLayers.get(key);
  if (previous !== undefined) table.root = table.root.filter((layer) => !previous.includes(layer));
  runtimeLayers.delete(key);
  overridingKeys.delete(key);
  if (variables !== undefined) {
    const names = [variables.all, variables.light, variables.dark].flatMap((values) => Object.keys(values ?? {}));
    if (names.some((name) => !isRuntimeVariable(name, table.runtime))) overridingKeys.add(key);
    if (process.env.NODE_ENV !== "production") warnStatic(variables);
    const layers: Layer[] = [];
    const add = (values: Readonly<Record<string, string>> | undefined, when: Layer["when"]) => {
      if (values === undefined) return;
      layers.push({ when, decls: Object.entries(values), order: RUNTIME_ORDER + layers.length });
    };
    add(variables.all, []);
    add(variables.light, [{ kind: "scheme", value: "light" }]);
    add(variables.dark, [{ kind: "scheme", value: "dark" }]);
    table.root.push(...layers);
    runtimeLayers.set(key, layers);
  }
  // Runtime class lists re-read which conditions the new values depend on.
  cache = new Map();
  bumpSourceGeneration();
}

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
