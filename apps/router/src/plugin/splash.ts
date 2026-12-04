import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, extname, resolve } from "node:path";
import type { Plugin } from "rolldown";

/** The `splash` plugin option, as written in app.json. */
export interface SplashOptions {
  /** The launch layer's color, `#rrggbb`. */
  backgroundColor?: string;
  /** The launch layer's centered image, relative to the app root. */
  image?: string;
  dark?: { backgroundColor?: string; image?: string };
  intro?: {
    /** A video played after launch, muted; needs the `@nitro-router/splash` package. */
    video?: string;
    /** An image shown after launch instead of a video. */
    image?: string;
    resizeMode?: "contain" | "cover";
    until?: "ended";
    minDurationMs?: number;
    maxDurationMs: number;
    respectReduceMotion?: boolean;
  };
}

export const VIDEO_PACKAGE = "@nitro-router/splash";
const HEX = /^#[0-9a-fA-F]{6}$/;

/** Validates the `splash` option, naming the first key that is wrong. */
export function parseSplash(input: unknown): SplashOptions {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new Error(`nitro-router/plugin option "splash" must be an object.`);
  }
  const splash = input as SplashOptions;
  for (const [key, value] of [
    ["splash.backgroundColor", splash.backgroundColor],
    ["splash.dark.backgroundColor", splash.dark?.backgroundColor],
  ] as const) {
    if (value !== undefined && !HEX.test(value)) throw new Error(`${key} must be a color like "#1a2b3c".`);
  }
  if (splash.intro !== undefined) {
    if (typeof splash.intro.maxDurationMs !== "number") throw new Error(`splash.intro.maxDurationMs must be a number.`);
    if (splash.intro.video === undefined && splash.intro.image === undefined) {
      throw new Error(`splash.intro needs a video or an image.`);
    }
  }
  return splash;
}

/** `#rrggbb` as Nitro UI's 0xRRGGBBAA. */
export const colorNumber = (hex: string | undefined) =>
  hex === undefined ? undefined : Number.parseInt(`${hex.slice(1)}ff`, 16);

/**
 * The file name a video intro gets in both native projects: Android resource names allow only
 * lowercase letters, digits and underscores, so both apps use that form.
 */
export function videoResourceName(path: string) {
  const extension = extname(path);
  return `${basename(path, extension)
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")}${extension.toLowerCase()}`;
}

export const SPLASH = "virtual:nitro-router/splash";
const RESOLVED = "\0nitro-router:splash";

/** Serves the splash configuration and its images to nitro-router/entry. */
export function splashPlugin(root: string, splash: SplashOptions | undefined): Plugin {
  const image = (path: string | undefined, name: string) =>
    path === undefined ? `const ${name} = undefined;` : `import ${name} from ${JSON.stringify(resolve(root, path))};`;
  return {
    name: "nitro-router:splash",
    resolveId(source) {
      return source === SPLASH ? RESOLVED : null;
    },
    load(id) {
      if (id !== RESOLVED) return null;
      if (splash === undefined) return "export const splash = undefined;";
      const intro = splash.intro;
      if (intro?.video !== undefined) {
        const require = createRequire(resolve(root, "package.json"));
        try {
          require.resolve(`${VIDEO_PACKAGE}/package.json`);
        } catch {
          throw new Error(
            `splash.intro.video needs the ${VIDEO_PACKAGE} package. Install it in the app, or use splash.intro.image.`,
          );
        }
        if (!existsSync(resolve(root, intro.video)))
          throw new Error(`splash.intro.video ${intro.video} does not exist.`);
      }
      return [
        image(splash.image, "image"),
        image(splash.dark?.image, "darkImage"),
        image(intro?.image, "introImage"),
        intro?.video === undefined
          ? "const loadVideo = undefined;"
          : `const loadVideo = () => import(${JSON.stringify(VIDEO_PACKAGE)});`,
        `export const splash = {`,
        `  backgroundColor: ${JSON.stringify(colorNumber(splash.backgroundColor))},`,
        `  darkBackgroundColor: ${JSON.stringify(colorNumber(splash.dark?.backgroundColor ?? splash.backgroundColor))},`,
        `  image, darkImage,`,
        `  intro: ${
          intro === undefined
            ? "undefined"
            : `{ ...${JSON.stringify({ ...intro, video: intro.video === undefined ? undefined : videoResourceName(intro.video) })}, image: introImage, loadVideo }`
        },`,
        `};`,
      ].join("\n");
    },
  };
}
