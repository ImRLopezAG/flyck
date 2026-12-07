import { existsSync } from "node:fs";
import { join } from "node:path";
import { readAuthEntry } from "../cli/entries";
// permissions — begin
const providers = new Set<(root: string) => string[]>();
export const provideDeclaredUsageStrings = (provider: (root: string) => string[]) => {
  providers.add(provider);
};
// permissions — end

/**
 * The source-language usage strings app.json declares, which `setup` writes to Info.plist and
 * translates from the catalogs: Face ID's, and each permission's. Extraction keeps them as live
 * messages, under the ids the usage-string writer reads, so their translations survive.
 */
export function declaredUsageStrings(root: string): string[] {
  if (!existsSync(join(root, "app.json"))) return [];
  const strings: string[] = [];
  // biometric — begin
  const faceId = readAuthEntry(root)?.faceIdUsageDescription;
  if (faceId !== undefined) strings.push(faceId);
  // biometric — end
  // permissions — begin
  for (const provider of providers) strings.push(...provider(root));
  // permissions — end
  return strings;
}
