import { readFileSync } from "node:fs";
import { join } from "node:path";
import { iosAppFolder } from "../cli-kit/paths";
import { parsePlist, writePlist, type PlistValue } from "../cli-kit/plist";
export function planWindows(root: string, multiWindow: boolean | undefined) {
  if (multiWindow !== true) return [];
  const path = join(iosAppFolder(root), "Info.plist");
  const plist = parsePlist(readFileSync(path, "utf8")) as Record<string, PlistValue>;
  const manifest = plist.UIApplicationSceneManifest;
  const previous = manifest && typeof manifest === "object" && !Array.isArray(manifest) ? manifest : {};
  return [
    {
      path,
      text: writePlist({
        ...plist,
        UIApplicationSceneManifest: { ...previous, UIApplicationSupportsMultipleScenes: true },
      }),
    },
  ];
}
