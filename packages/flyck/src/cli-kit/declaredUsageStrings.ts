import { existsSync } from "node:fs";
import { join } from "node:path";
import { readAuthEntry } from "../cli/entries";
// permissions — begin
import { readPermissionsEntry, usageStrings } from "../cli/permissions";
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
  const permissions = readPermissionsEntry(root);
  if (permissions !== undefined) strings.push(...Object.values(usageStrings(permissions)));
  // permissions — end
  return strings;
}
