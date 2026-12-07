import { getCapability, nitroModule, type CapabilityDefinition, type NitroUiPackage } from "./define";

export interface CapabilityDetection {
  supported: boolean;
  /** What decided it: the probe, the installed version, or neither. */
  via: "probe" | "version" | "none";
}

let installedVersions: Partial<Record<NitroUiPackage, string>> = {};
const detected = new Map<string, CapabilityDetection>();

/** The installed Nitro UI versions, for capabilities whose probe can't tell. `flyck doctor` passes them. */
export function setInstalledVersions(versions: Partial<Record<NitroUiPackage, string>>): void {
  installedVersions = { ...versions };
  detected.clear();
}

/** Forgets every detection, so the next check probes again. */
export function resetCapabilityDetection(): void {
  detected.clear();
}

/** Compares two `x.y.z` versions, ignoring pre-release tags: negative when `a` is older. */
export function compareVersions(a: string, b: string): number {
  const parts = (version: string) => version.replace(/^v/, "").split(/[-+]/)[0]!.split(".").map(Number);
  const [left, right] = [parts(a), parts(b)];
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    const difference = (left[index] ?? 0) - (right[index] ?? 0);
    if (Number.isNaN(difference)) return 0;
    if (difference !== 0) return difference;
  }
  return 0;
}

/** Probes first; when the probe finds nothing, the installed version decides. */
export function detectCapability(
  definition: CapabilityDefinition,
  versions: Partial<Record<NitroUiPackage, string>> = installedVersions,
): CapabilityDetection {
  let probed: boolean | undefined;
  try {
    probed = definition.probe?.();
  } catch {
    probed = undefined;
  }
  if (probed === true) return { supported: true, via: "probe" };
  const installed = versions[definition.package];
  if (definition.minVersion !== undefined && installed !== undefined) {
    return { supported: compareVersions(installed, definition.minVersion) >= 0, via: "version" };
  }
  return { supported: false, via: probed === false ? "probe" : "none" };
}

/** Whether the installed Nitro UI supports capability `id`; detected once and remembered. */
export function isCapabilitySupported(id: string): boolean {
  const cached = detected.get(id);
  if (cached !== undefined) return cached.supported;
  const definition = getCapability(id);
  // Only defined capabilities are gated; anything else is plain stock behaviour.
  if (definition === undefined) return true;
  // A package that isn't loaded has no native views to give an option to; probe once it is.
  if (definition.probe !== undefined && nitroModule(definition.package) === undefined) return true;
  const detection = detectCapability(definition);
  detected.set(id, detection);
  return detection.supported;
}

/** Fixes a capability's detection, as a Nitro UI with or without the support would; for tests. */
export function overrideCapability(id: string, supported: boolean): void {
  detected.set(id, { supported, via: "probe" });
}
