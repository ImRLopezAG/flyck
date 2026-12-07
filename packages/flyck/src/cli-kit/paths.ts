import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
/** The folder holding the iOS app's Info.plist. */
export function iosAppFolder(root: string) {
  const ios = join(root, "ios");
  for (const entry of existsSync(ios) ? readdirSync(ios, { withFileTypes: true }) : []) {
    if (entry.isDirectory() && existsSync(join(ios, entry.name, "Info.plist"))) return join(ios, entry.name);
  }
  throw new Error("No iOS app folder with an Info.plist under ios/.");
}
