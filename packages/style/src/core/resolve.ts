import { mapDeclarations } from "./map";
import type { Condition, Declaration, Layer, NativeStyle, ResolveEnv, StyleTable, StyleWarning } from "./types";
import { substituteVars } from "./values";

export type RootTable = Pick<StyleTable, "root" | "initial" | "noInherit">;

export interface ResolveInput {
  /** The element's layers, from its classes, in any order. */
  layers: readonly Layer[];
  table: RootTable;
  /** Whether a condition holds now. */
  active: (condition: Condition) => boolean;
  /** Inheritable custom properties set by ancestors. */
  inherited?: Readonly<Record<string, string>>;
  /** Custom properties set on the element itself, such as StyleX dynamic values. */
  inline?: Readonly<Record<string, string>>;
  env?: ResolveEnv;
}

export interface Resolved {
  native: NativeStyle;
  warnings: StyleWarning[];
  /** Inheritable custom properties the element's descendants see. */
  vars: Record<string, string>;
}

const byOrder = (a: Layer, b: Layer) => a.order - b.order;

/** Resolves an element's layers into Nitro UI props for the conditions that hold now. */
export function resolveStyle(input: ResolveInput): Resolved {
  const { table, active } = input;
  const holds = (layer: Layer) => layer.when.every(active);
  const vars = new Map<string, string>(Object.entries(table.initial));
  for (const layer of [...table.root].sort(byOrder)) {
    if (holds(layer)) for (const [name, value] of layer.decls) vars.set(name, value);
  }
  for (const [name, value] of Object.entries(input.inherited ?? {})) vars.set(name, value);
  const own = new Map<string, string>();
  const decls: Declaration[] = [];
  for (const layer of [...input.layers].sort(byOrder)) {
    if (!holds(layer)) continue;
    for (const decl of layer.decls) {
      if (decl[0].startsWith("--")) own.set(decl[0], decl[1]);
      else decls.push(decl);
    }
  }
  for (const [name, value] of Object.entries(input.inline ?? {})) own.set(name, value);
  for (const [name, value] of own) vars.set(name, value);
  const lookup = (name: string) => vars.get(name);
  const resolved = decls.map(([property, value]) => [property, substituteVars(value, lookup)] as const);
  const { native, warnings } = mapDeclarations(resolved, input.env);
  const noInherit = new Set(table.noInherit);
  const descendants: Record<string, string> = { ...input.inherited };
  for (const [name, value] of own) {
    if (noInherit.has(name)) continue;
    const substituted = substituteVars(value, lookup);
    // A definition that only resolves through a fallback inside its own cycle is invalid, and
    // stays invalid for descendants while still shadowing values from the root or ancestors.
    descendants[name] =
      substituted === null ? value : substituteVars(value, lookup, name) === null ? "initial" : substituted;
  }
  return { native, warnings, vars: descendants };
}

/** What an element's styles depend on at runtime. */
export interface Dependencies {
  /** Conditions its layers, or the root variables they read, depend on. */
  conditions: Condition[];
  /** It reads `env()`, such as the safe area. */
  env: boolean;
  /**
   * It reads a variable an ancestor's class can override, or one with no definition or fallback at build
   * time, such as a StyleX token defined in a module not compiled yet.
   */
  inherits: boolean;
  /** It sets a variable descendants can read. */
  provides: boolean;
  /** It reads a root variable apps set at runtime: a `--color-theme-*` one (the app theme's colours) or one named in `runtimeVariables`. */
  runtime?: boolean;
}

/** Whether `name` is a root variable apps set at runtime, so classes reading it cannot be constants. */
export function isRuntimeVariable(name: string, runtime: readonly string[] | undefined): boolean {
  return name.startsWith("--color-theme-") || (runtime?.includes(name) ?? false);
}

/** Custom properties some class sets that descendants inherit, such as a StyleX theme's. */
export function overridableVars(table: StyleTable): Set<string> {
  const noInherit = new Set(table.noInherit);
  const names = new Set<string>();
  for (const layers of Object.values(table.classes)) {
    for (const layer of layers) {
      for (const [name] of layer.decls) if (name.startsWith("--") && !noInherit.has(name)) names.add(name);
    }
  }
  return names;
}

export const conditionKey = (condition: Condition) => JSON.stringify(condition);

/** Finds the runtime inputs an element's styles read. An element with none compiles to constants. */
export function dependencies(
  layers: readonly Layer[],
  table: StyleTable,
  overridable: ReadonlySet<string>,
): Dependencies {
  const conditions = new Map<string, Condition>();
  const add = (condition: Condition) => conditions.set(conditionKey(condition), condition);
  const seen = new Set<string>();
  let env = false;
  let inherits = false;
  let provides = false;
  let runtime = false;
  const defined = (name: string) =>
    name in table.initial ||
    table.root.some((layer) => layer.decls.some(([property]) => property === name)) ||
    layers.some((layer) => layer.decls.some(([property]) => property === name));
  const visit = (value: string) => {
    if (value.includes("env(")) env = true;
    for (const match of value.matchAll(/var\(\s*(--[\w-]+)\s*(,?)/g)) {
      const name = match[1]!;
      if (match[2] === "" && !defined(name)) inherits = true;
      if (seen.has(name)) continue;
      seen.add(name);
      if (overridable.has(name)) inherits = true;
      if (isRuntimeVariable(name, table.runtime)) runtime = true;
      for (const layer of table.root) {
        for (const [defined, definition] of layer.decls) {
          if (defined !== name) continue;
          layer.when.forEach(add);
          visit(definition);
        }
      }
      for (const layer of layers)
        for (const [defined, definition] of layer.decls) if (defined === name) visit(definition);
    }
  };
  for (const layer of layers) {
    layer.when.forEach(add);
    for (const [property, value] of layer.decls) {
      if (property.startsWith("--") && overridable.has(property)) provides = true;
      visit(value);
    }
  }
  return { conditions: [...conditions.values()], env, inherits, provides, ...(runtime ? { runtime } : {}) };
}

export function isStatic(deps: Dependencies) {
  return deps.conditions.length === 0 && !deps.env && !deps.inherits && !deps.provides && !deps.runtime;
}

/** The layers of each class, skipping unknown classes as a browser does. */
export function classLayers(table: Pick<StyleTable, "classes">, classNames: Iterable<string>): Layer[] {
  const layers: Layer[] = [];
  for (const name of classNames) {
    if (Object.hasOwn(table.classes, name)) layers.push(...table.classes[name]!);
  }
  return layers;
}

/** Splits a class attribute into its class names. */
export const splitClassNames = (value: string) => value.split(/\s+/).filter((name) => name !== "");

/** Group names a class list starts, from `group` or `group/name`; `""` is the unnamed group. */
export function groupsOf(names: readonly string[]): string[] {
  return names.flatMap((name) => (name === "group" ? [""] : name.startsWith("group/") ? [name.slice(6)] : []));
}
