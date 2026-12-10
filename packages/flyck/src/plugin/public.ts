import { existsSync, mkdirSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { isAbsolute, join, normalize, relative, resolve, sep } from "node:path";
import type { Plugin } from "rolldown";
import type { IconOptions } from "./icon";
import type { SplashOptions } from "./splash";

/** The folder at the app root that holds every asset flyck manages: the app icon, splash images, notification icon. */
export const PUBLIC_DIRECTORY = "public";

export const publicDirectory = (root: string) => join(root, PUBLIC_DIRECTORY);

const WHAT_GOES_THERE =
  "it holds the assets flyck copies into the native projects (the app icon, splash images and video, the notification icon), " +
  "and app.json's asset paths are relative to it";

/** The error, or undefined, for an app root without a `public/` folder. */
export function missingPublicDirectory(root: string): string | undefined {
  const path = publicDirectory(root);
  if (existsSync(path) && statSync(path).isDirectory()) return undefined;
  return `flyck: the app has no ${PUBLIC_DIRECTORY}/ folder at ${path}. Create it (mkdir ${PUBLIC_DIRECTORY}, or run flyck setup): ${WHAT_GOES_THERE}.`;
}

/** Throws the actionable error when the app root has no `public/` folder. */
export function requirePublicDirectory(root: string): string {
  const message = missingPublicDirectory(root);
  if (message !== undefined) throw new Error(message);
  return publicDirectory(root);
}

/** Creates `public/` (with a .gitkeep so git keeps it while empty); returns the paths it wrote. */
export function ensurePublicDirectory(root: string): string[] {
  if (missingPublicDirectory(root) === undefined) return [];
  const path = publicDirectory(root);
  mkdirSync(path, { recursive: true });
  const keep = join(path, ".gitkeep");
  writeFileSync(keep, "");
  return [keep];
}

const inside = (parent: string, child: string) => child === parent || child.startsWith(parent + sep);

/**
 * The absolute path of an app.json asset path, which is relative to `public/`: "icon/icon.png" is
 * public/icon/icon.png. Paths from before the convention ("./assets/icon.png", "public/icon.png",
 * an absolute path) and paths that leave public/ are errors that name the value to write instead;
 * nothing is guessed.
 */
export function publicAsset(root: string, path: string, label: string): string {
  const directory = requirePublicDirectory(root);
  const posix = path.replace(/\\/g, "/");
  const hint = (suggested: string) =>
    `${label} "${path}" ${suggested}. Asset paths are relative to ${PUBLIC_DIRECTORY}/: move the file into ${PUBLIC_DIRECTORY}/ and write the path from there, such as "icon/icon.png" for ${PUBLIC_DIRECTORY}/icon/icon.png.`;
  if (isAbsolute(path) || /^[a-zA-Z]:/.test(posix)) throw new Error(hint("is absolute"));
  if (posix.startsWith("./")) {
    const rest = posix.slice(2).replace(/^assets\//, "");
    throw new Error(`${hint("starts with ./")} Write "${rest}" once the file is at ${PUBLIC_DIRECTORY}/${rest}.`);
  }
  if (posix.startsWith(`${PUBLIC_DIRECTORY}/`)) {
    throw new Error(
      `${hint(`names the ${PUBLIC_DIRECTORY}/ folder`)} Write "${posix.slice(PUBLIC_DIRECTORY.length + 1)}".`,
    );
  }
  const absolute = resolve(directory, normalize(path));
  if (!inside(resolve(directory), absolute) || absolute === resolve(directory)) {
    throw new Error(
      `${label} "${path}" is outside the ${PUBLIC_DIRECTORY}/ folder; app assets must live in ${PUBLIC_DIRECTORY}/.`,
    );
  }
  if (!existsSync(absolute)) {
    const legacy = resolve(root, path);
    const moved = existsSync(legacy)
      ? ` It is at ${relative(root, legacy)}, outside ${PUBLIC_DIRECTORY}/: move it to ${PUBLIC_DIRECTORY}/${posix}.`
      : "";
    throw new Error(`${label} "${path}" does not exist in ${PUBLIC_DIRECTORY}/ (${absolute}).${moved}`);
  }
  if (!inside(realpathSync(directory), realpathSync(absolute))) {
    throw new Error(`${label} "${path}" links outside the ${PUBLIC_DIRECTORY}/ folder.`);
  }
  return absolute;
}

const HEX = /^#[0-9a-fA-F]{6}$/;

/** The icon option with every image path resolved into `public/`. */
export function publicIcon(root: string, icon: IconOptions | undefined): IconOptions | undefined {
  if (icon === undefined) return undefined;
  const label = 'flyck/plugin option "icon"';
  const at = (path: string, key: string) => publicAsset(root, path, `${label}.${key}`);
  const ios = icon.ios === undefined ? undefined : { ...icon.ios };
  if (ios?.dark !== undefined) ios.dark = at(ios.dark, "ios.dark");
  if (ios?.tinted !== undefined) ios.tinted = at(ios.tinted, "ios.tinted");
  const android = icon.android === undefined ? undefined : { ...icon.android };
  if (android?.foreground !== undefined) android.foreground = at(android.foreground, "android.foreground");
  if (android?.monochrome !== undefined) android.monochrome = at(android.monochrome, "android.monochrome");
  if (android?.background !== undefined && !HEX.test(android.background)) {
    android.background = at(android.background, "android.background");
  }
  return {
    image: at(icon.image, "image"),
    ...(ios === undefined ? {} : { ios }),
    ...(android === undefined ? {} : { android }),
  };
}

/** The splash option with every image and video path resolved into `public/`. */
export function publicSplash(root: string, splash: SplashOptions | undefined): SplashOptions | undefined {
  if (splash === undefined) return undefined;
  const label = 'flyck/plugin option "splash"';
  const at = (path: string | undefined, key: string) =>
    path === undefined ? undefined : publicAsset(root, path, `${label}.${key}`);
  const next: SplashOptions = { ...splash };
  if (splash.image !== undefined) next.image = at(splash.image, "image");
  if (splash.dark !== undefined) {
    next.dark = { ...splash.dark };
    if (splash.dark.image !== undefined) next.dark.image = at(splash.dark.image, "dark.image");
  }
  if (splash.intro !== undefined) {
    next.intro = { ...splash.intro };
    if (splash.intro.image !== undefined) next.intro.image = at(splash.intro.image, "intro.image");
    if (splash.intro.video !== undefined) next.intro.video = at(splash.intro.video, "intro.video");
  }
  return next;
}

/** Fails the build without `public/` and watches it, so dev rebuilds when an asset in it changes. */
export function publicPlugin(root: string): Plugin {
  return {
    name: "flyck:public",
    buildStart() {
      this.addWatchFile(requirePublicDirectory(root));
    },
  };
}
