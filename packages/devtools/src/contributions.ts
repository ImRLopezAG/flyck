import { extensionRegistry } from "flyck/kit";

/** Feature packages supply their inspector state without importing each other. */
export function inspectorContributions() {
  const panels = new Set<string>();
  const state: Record<string, unknown> = {};
  for (const extension of extensionRegistry.extensions()) {
    for (const panel of extension.devtools?.panels ?? []) panels.add(panel);
    Object.assign(state, extension.devtools?.snapshot?.());
  }
  return { panels: [...panels].sort(), state };
}
