import type { CapabilityDefinition } from "./define";

const warned = new Set<string>();

/** The development warning for a capability the installed Nitro UI lacks. */
export function capabilityMessage(definition: CapabilityDefinition): string {
  const needs =
    definition.minVersion === undefined
      ? `a ${definition.package} release with it (none yet, 0.4.0 lacks it)`
      : `${definition.package} >= ${definition.minVersion}`;
  const pr = definition.pr ?? "no upstream PR yet";
  return `flyck: ${definition.id} needs ${needs} (${pr}). It does nothing on the installed Nitro UI.`;
}

/** Warns once per capability, in development only. */
export function warnUnsupported(definition: CapabilityDefinition): void {
  if (process.env.NODE_ENV === "production") return;
  if (warned.has(definition.id)) return;
  warned.add(definition.id);
  console.warn(capabilityMessage(definition));
}

/** Forgets which capabilities have warned; for tests. */
export function resetCapabilityWarnings(): void {
  warned.clear();
}
