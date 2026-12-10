import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * The folder holding the iOS app's Info.plist. Extensions such as widgets have their own folder
 * and Info.plist under ios/, so the app's is the one with its delegate, else one that isn't an
 * extension's.
 */
export function iosAppFolder(root: string) {
  const ios = join(root, "ios");
  const folders = (existsSync(ios) ? readdirSync(ios, { withFileTypes: true }) : [])
    .filter((entry) => entry.isDirectory() && existsSync(join(ios, entry.name, "Info.plist")))
    .map((entry) => join(ios, entry.name));
  const app =
    folders.find((folder) =>
      ["AppDelegate.swift", "SceneDelegate.swift"].some((file) => existsSync(join(folder, file))),
    ) ??
    folders.find((folder) => !readFileSync(join(folder, "Info.plist"), "utf8").includes("<key>NSExtension</key>")) ??
    folders[0];
  if (app === undefined) throw new Error("No iOS app folder with an Info.plist under ios/.");
  return app;
}
