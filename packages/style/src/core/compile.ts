import type { StyleSheet } from "./css";
import {
  classLayers,
  dependencies,
  groupsOf,
  isStatic,
  overridableVars,
  resolveStyle,
  splitClassNames,
  type Dependencies,
} from "./resolve";
import type { Layer, NativeStyle, StyleTable, StyleWarning } from "./types";

/** An element whose styles change at runtime: its layers and what they depend on. */
export interface ElementDescriptor {
  layers: Layer[];
  deps: Dependencies;
  /** Groups the element starts, which its descendants' `group-*` styles read. */
  groups?: string[];
}

export type CompiledClassName =
  | { kind: "static"; native: NativeStyle; warnings: StyleWarning[] }
  | { kind: "dynamic"; descriptor: ElementDescriptor; warnings: StyleWarning[] };

const overridable = new WeakMap<StyleTable, Set<string>>();

/** Compiles a class list known at build time: constants when nothing can change, else a descriptor. */
export function compileClassName(sheet: StyleSheet, className: string): CompiledClassName {
  const table = sheet.table;
  let vars = overridable.get(table);
  if (vars === undefined) overridable.set(table, (vars = overridableVars(table)));
  const names = splitClassNames(className);
  const layers = classLayers(table, names);
  const warnings = names.flatMap((name) => sheet.warningsFor(name));
  const deps = dependencies(layers, table, vars);
  const groups = groupsOf(names);
  if (groups.length > 0) return { kind: "dynamic", descriptor: { layers, deps, groups }, warnings };
  if (!isStatic(deps)) return { kind: "dynamic", descriptor: { layers, deps }, warnings };
  const { native } = resolveStyle({ layers, table, active: () => true });
  return { kind: "static", native, warnings };
}
