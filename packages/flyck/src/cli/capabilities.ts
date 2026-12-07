import type { CapabilityDefinition, NitroUiPackage } from "../capabilities/define";
import { detectCapability, setInstalledVersions } from "../capabilities/detect";
import { capabilityTable } from "../capabilities/table";
import { packageFolder, readManifest } from "./discover";

const nitroUiPackages: readonly NitroUiPackage[] = [
  "nitro-ui-navigation",
  "nitro-ui-renderer",
  "nitro-ui-runtime",
  "nitro-ui-bundler",
  "nitro-core",
];

/** The Nitro UI packages installed for the app at `root`, with their versions. */
export function installedNitroUiVersions(root: string): Partial<Record<NitroUiPackage, string>> {
  const versions: Partial<Record<NitroUiPackage, string>> = {};
  for (const name of nitroUiPackages) {
    const folder = packageFolder(root, name);
    const version = folder === undefined ? undefined : readManifest(folder).version;
    if (version !== undefined) versions[name] = version;
  }
  return versions;
}

/** One line per Flyck feature the installed Nitro UI lacks: the release it needs and its upstream PR. */
export function doctorCapabilities(root: string, table: readonly CapabilityDefinition[] = capabilityTable): string[] {
  const versions = installedNitroUiVersions(root);
  setInstalledVersions(versions);
  return table
    .filter((definition) => !detectCapability(definition, versions).supported)
    .map((definition) => {
      const needs =
        definition.minVersion === undefined
          ? `a ${definition.package} release with it (none yet)`
          : `${definition.package} >= ${definition.minVersion}`;
      return `${definition.id} needs ${needs}; ${definition.pr ?? "no upstream PR yet"}. ${definition.summary}`;
    });
}
