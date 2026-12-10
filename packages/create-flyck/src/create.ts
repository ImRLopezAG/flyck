import { chmodSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Files whose contents get the app's names substituted in; everything else is copied as is. */
const TEXT_FILE = /\.(json|tsx?|md|kts|kt|xml|plist|pbxproj|xcscheme|swift|storyboard|properties|gradle)$|^_gitignore$/;
/** Names npm and git leave out of a published folder, stored under another name and restored on copy. */
const RENAMED = new Map([["_gitignore", ".gitignore"]]);
/** Entries that don't make a folder "non-empty": a fresh `git init` or a Finder file. */
const HARMLESS = new Set([".git", ".DS_Store"]);
/** Words Kotlin and Java reserve; a package segment can't be one of them. */
const RESERVED = new Set(
  (
    "abstract assert boolean break byte case catch char class const continue default do double else enum extends " +
    "final finally float for goto if implements import instanceof int interface long native new package private " +
    "protected public return short static strictfp super switch synchronized this throw throws transient try void " +
    "volatile while true false null as fun in is object typealias typeof val var when"
  ).split(" "),
);

/** Schemes the system or the web own, which flyck's linking option rejects (see flyck's plugin/linking.ts). */
const RESERVED_SCHEMES = new Set(["http", "https", "file", "content", "javascript", "data", "about", "intent"]);

export interface CreateOptions {
  /** The folder to create; its last segment names the app unless `name` says otherwise. */
  directory: string;
  /** The app's display name. Letters, digits, `-` and `_`, starting with a letter. */
  name?: string;
  /** The iOS bundle identifier and Android application id. Defaults to `com.example.<name>`. */
  bundleId?: string;
  /** The version range written for `flyck`, `@flyck/ui` and `@flyck/style`. Defaults to this starter's version. */
  flyckVersion?: string;
  /** Replaces the range written for named dependencies, e.g. a `file:` link to a local tarball. */
  specs?: Readonly<Record<string, string>>;
}

export interface CreatedApp {
  /** Absolute path of the new app. */
  root: string;
  name: string;
  bundleId: string;
  /** Paths of every file written, relative to `root`. */
  files: string[];
}

export function templateDirectory(): string {
  return join(dirname(fileURLToPath(import.meta.url)), "..", "template");
}

export function starterVersion(): string {
  const manifest = JSON.parse(readFileSync(join(templateDirectory(), "..", "package.json"), "utf8")) as {
    version: string;
  };
  return manifest.version;
}

export function validateName(name: string): string {
  if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(name) || name.length > 40) {
    throw new Error(`"${name}" can't name an app: use up to 40 letters, digits, "-" or "_", starting with a letter.`);
  }
  return name;
}

/**
 * Accepts what both platforms allow: Apple bundle ids take letters, digits, hyphens and dots but
 * no underscores, and the Android package, derived by `androidPackageOf`, takes no hyphens.
 */
export function validateBundleId(bundleId: string): string {
  const segments = bundleId.split(".");
  const ok =
    segments.length >= 2 && segments.every((segment) => /^[a-z][a-z0-9-]*$/.test(segment) && !RESERVED.has(segment));
  if (!ok) {
    throw new Error(
      `"${bundleId}" isn't a usable bundle id: use lowercase dotted segments such as com.example.my-app, each starting with a letter, with letters, digits and hyphens only (iOS rejects underscores), and not a Kotlin or Java keyword.`,
    );
  }
  return bundleId;
}

/** The Android application id and Kotlin package for a bundle id: Kotlin names take no hyphens. */
export function androidPackageOf(bundleId: string): string {
  return bundleId.replaceAll("-", "_");
}

function slugOf(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function assertEmpty(root: string) {
  if (!existsSync(root)) return;
  if (!statSync(root).isDirectory()) throw new Error(`${root} exists and is not a folder.`);
  const entries = readdirSync(root).filter((entry) => !HARMLESS.has(entry));
  if (entries.length > 0) {
    throw new Error(
      `${root} is not empty (${entries.slice(0, 3).join(", ")}${entries.length > 3 ? ", …" : ""}). Choose a new folder.`,
    );
  }
}

function walk(root: string, at = root): string[] {
  return readdirSync(at, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(root, join(at, entry.name)) : [relative(root, join(at, entry.name))],
  );
}

/** Copies the template into `directory` with the app's names substituted in. It never touches anything else. */
export function createApp(options: CreateOptions): CreatedApp {
  const root = resolve(options.directory);
  const name = validateName(options.name ?? basename(root));
  const slug = slugOf(name);
  // The URL scheme and default bundle id come from the name; report a bad one against the name.
  if (RESERVED_SCHEMES.has(slug)) {
    throw new Error(
      `"${name}" can't name an app: its URL scheme "${slug}://" belongs to the system. Choose another name with --name.`,
    );
  }
  if (options.bundleId === undefined && RESERVED.has(slug)) {
    throw new Error(
      `"${name}" can't name an app with the default bundle id: "${slug}" is a Kotlin or Java keyword, so com.example.${slug} isn't a valid Android package. Choose another name with --name, or pass --bundle-id.`,
    );
  }
  const bundleId = validateBundleId(options.bundleId ?? `com.example.${slug}`);
  assertEmpty(root);

  const version = options.flyckVersion ?? starterVersion();
  const tokens: Record<string, string> = {
    __APP_NAME__: name,
    __APP_SLUG__: slug,
    __PACKAGE_NAME__: name.toLowerCase().replace(/_/g, "-"),
    __BUNDLE_ID__: bundleId,
    __ANDROID_PACKAGE__: androidPackageOf(bundleId),
    __BUNDLE_PATH__: androidPackageOf(bundleId).replaceAll(".", "/"),
    __FLYCK_VERSION__: version,
  };
  const substitute = (text: string) => text.replace(/__[A-Z_]+__/g, (token) => tokens[token] ?? token);

  const template = templateDirectory();
  const files: string[] = [];
  mkdirSync(root, { recursive: true });
  for (const source of walk(template)) {
    const segments = source.split("/").map((segment) => substitute(RENAMED.get(segment) ?? segment));
    const target = segments.join("/");
    const destination = join(root, target);
    mkdirSync(dirname(destination), { recursive: true });
    if (TEXT_FILE.test(basename(source))) {
      writeFileSync(destination, substitute(readFileSync(join(template, source), "utf8")));
    } else {
      cpSync(join(template, source), destination);
    }
    // Keeps executable bits, such as gradlew's.
    chmodSync(destination, statSync(join(template, source)).mode & 0o777);
    files.push(target);
  }
  for (const [dependency, spec] of Object.entries(options.specs ?? {})) pinDependency(root, dependency, spec);
  return { root, name, bundleId, files: files.sort() };
}

function pinDependency(root: string, dependency: string, spec: string) {
  const path = join(root, "package.json");
  const manifest = JSON.parse(readFileSync(path, "utf8")) as Record<string, Record<string, string> | undefined>;
  let found = false;
  for (const field of ["dependencies", "devDependencies"]) {
    const table = manifest[field];
    if (table !== undefined && dependency in table) {
      table[dependency] = spec;
      found = true;
    }
  }
  if (!found) throw new Error(`The starter has no dependency named ${dependency}.`);
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
}
