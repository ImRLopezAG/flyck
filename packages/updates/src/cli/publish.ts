import { spawnSync } from "node:child_process";
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { dirname, join, relative, resolve } from "node:path";
import { readUpdatesEntry } from "./setup";

export type Platform = "ios" | "android";

/** The manifest a publish writes: the Expo Updates protocol's fields, so either client can read it. */
export interface PublishedManifest {
  id: string;
  createdAt: string;
  runtimeVersion: string;
  schemaVersion?: string;
  launchAsset: { key: string; hash: string; url: string; contentType: string; fileExtension: string };
  assets: never[];
  metadata: Record<string, string>;
  extra: { flyck: { platform: Platform; frameworkHash: string; message?: string } };
}

export const base64Url = (bytes: Buffer) => bytes.toString("base64url");
export const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest();

/** The raw 32-byte public key of an ed25519 key, base64: the form app.json and the native side use. */
export function rawPublicKey(privatePem: string): string {
  const der = createPublicKey(createPrivateKey(privatePem)).export({ format: "der", type: "spki" });
  return der.subarray(der.length - 32).toString("base64");
}

/** The signature header value for exactly these manifest bytes. */
export function signManifest(manifest: Buffer, privatePem: string): string {
  const signature = sign(null, manifest, createPrivateKey(privatePem)).toString("base64");
  return `sig="${signature}", keyid="main", alg="ed25519"`;
}

/** Builds the manifest for a launch bundle stored at `assets/<hex>.hbc`, relative to the manifest. */
export function buildManifest(input: {
  bundle: Buffer;
  runtimeVersion: string;
  schemaVersion?: string;
  platform: Platform;
  frameworkHash: string;
  message?: string;
  baseUrl?: string;
  id?: string;
  createdAt?: string;
}): { manifest: PublishedManifest; assetName: string } {
  const digest = sha256(input.bundle);
  const assetName = `${digest.toString("hex")}.hbc`;
  // The manifest sits at <runtimeVersion>/<platform>/manifest.json; assets are shared at the root.
  const url =
    input.baseUrl === undefined
      ? `../../assets/${assetName}`
      : `${input.baseUrl.replace(/\/$/, "")}/assets/${assetName}`;
  return {
    assetName,
    manifest: {
      id: input.id ?? randomUUID(),
      createdAt: input.createdAt ?? new Date().toISOString(),
      runtimeVersion: input.runtimeVersion,
      ...(input.schemaVersion === undefined ? {} : { schemaVersion: input.schemaVersion }),
      launchAsset: {
        key: digest.toString("hex"),
        hash: base64Url(digest),
        url,
        contentType: "application/javascript",
        fileExtension: ".hbc",
      },
      assets: [],
      metadata: {},
      extra: {
        flyck: {
          platform: input.platform,
          frameworkHash: input.frameworkHash,
          ...(input.message === undefined ? {} : { message: input.message }),
        },
      },
    },
  };
}

/**
 * Writes one platform's update into the static layout:
 *
 *     <out>/assets/<sha256>.hbc
 *     <out>/<runtimeVersion>/<platform>/manifest.json (+ .sig)
 *     <out>/<runtimeVersion>/<platform>/history/<id>.json
 *
 * It refuses a bundle whose native framework differs from the one already published for the
 * runtime version: that bundle would crash the binaries in the field.
 */
export function writeUpdate(
  out: string,
  input: Parameters<typeof buildManifest>[0],
  privatePem: string | undefined,
): PublishedManifest {
  const folder = join(out, input.runtimeVersion, input.platform);
  const latest = join(folder, "manifest.json");
  if (existsSync(latest)) {
    const previous = JSON.parse(readFileSync(latest, "utf8")) as PublishedManifest;
    if (previous.schemaVersion !== input.schemaVersion)
      throw new Error("The persistent schema changed. Ship a new binary with a new runtimeVersion.");
    if (
      previous.extra?.flyck?.frameworkHash !== undefined &&
      previous.extra.flyck.frameworkHash !== input.frameworkHash
    ) {
      throw new Error(
        `The native framework changed since the last ${input.platform} update for runtime version ${input.runtimeVersion}. ` +
          "React or Nitro UI differ from what the installed binaries contain: ship a new binary with a new runtimeVersion.",
      );
    }
  }
  const { manifest, assetName } = buildManifest(input);
  mkdirSync(join(out, "assets"), { recursive: true });
  mkdirSync(join(folder, "history"), { recursive: true });
  writeFileSync(join(out, "assets", assetName), input.bundle);
  const bytes = Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`);
  writeFileSync(join(folder, "history", `${manifest.id}.json`), bytes);
  writeFileSync(latest, bytes);
  if (privatePem === undefined) rmSync(`${latest}.sig`, { force: true });
  else writeFileSync(`${latest}.sig`, signManifest(bytes, privatePem));
  return manifest;
}

const BUILD_SCRIPT = `
const [release, entry, output, framework, assets, platform, reactCompiler, plugins, root] = process.argv.slice(1);
const { bundleStaticFramework } = await import(release);
await bundleStaticFramework(entry, output, framework, assets, platform, reactCompiler === "true", { root, entries: JSON.parse(plugins) });
`;

/** nitro-ui-bundler's release module, the one the app's nitro-ui-cli uses, which apps rarely list directly. */
export function bundlerRelease(root: string): string {
  const app = createRequire(join(root, "package.json"));
  let from: NodeRequire = app;
  try {
    from = createRequire(app.resolve("nitro-ui-cli/package.json"));
  } catch {}
  return join(dirname(from.resolve("nitro-ui-bundler/package.json")), "src", "release.ts");
}

/** Builds the Release bytecode and its native framework the way the app's Release build does. */
export function buildBundle(root: string, platform: Platform): { bundle: Buffer; frameworkHash: string } {
  const app = JSON.parse(readFileSync(join(root, "app.json"), "utf8")) as {
    entry?: string;
    reactCompiler?: boolean;
    bundler?: { plugins?: unknown[] };
  };
  const work = mkdtempSync(join(tmpdir(), "flyck-update-"));
  try {
    const output = join(work, "main.hbc");
    const framework = join(work, "framework.c");
    const result = spawnSync(
      "bun",
      [
        "-e",
        BUILD_SCRIPT,
        bundlerRelease(root),
        resolve(root, app.entry ?? "src/index.tsx"),
        output,
        framework,
        join(work, "assets"),
        platform,
        String(app.reactCompiler ?? true),
        JSON.stringify(app.bundler?.plugins ?? []),
        root,
      ],
      { cwd: root, stdio: "inherit", env: { ...process.env, NODE_ENV: "production" } },
    );
    if (result.status !== 0) throw new Error(`Building the ${platform} bundle failed.`);
    return { bundle: readFileSync(output), frameworkHash: sha256(readFileSync(framework)).toString("hex") };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/**
 * The native framework hash of the project as installed, computed exactly as {@link buildBundle}
 * computes it. A prebuilt `--bundle` without `--framework-hash` is recorded against it, so the
 * next normal publish for the runtime version still matches.
 */
export function installedFrameworkHash(root: string, platform: Platform): string {
  try {
    return buildBundle(root, platform).frameworkHash;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Could not compute the ${platform} native framework hash from this project (${reason}). ` +
        "Pass --framework-hash <sha256>, the hash of the framework the bundle was built against.",
    );
  }
}

/** What `publish` builds with; tests replace it. */
export interface UpdateBuilder {
  buildBundle: (root: string, platform: Platform) => { bundle: Buffer; frameworkHash: string };
  installedFrameworkHash: (root: string, platform: Platform) => string;
}

const defaultBuilder: UpdateBuilder = { buildBundle, installedFrameworkHash };

const USAGE = `Usage:
  flyck update keygen [--out <dir>]
      Writes updates-private.pem (keep it secret) and prints the public key for app.json.
  flyck update publish [--platform ios|android|all] [--out dist/updates] [--key <private.pem>]
                       [--runtime-version <v>] [--base-url <url>] [--message <text>]
                       [--bundle <file> [--framework-hash <sha256>]]
      Builds the Release bundle and writes a static manifest and assets directory.
      --bundle publishes a prebuilt bytecode file for one --platform. Its framework hash is
      --framework-hash when given, else computed from the project's installed native framework.
`;

function flag(argv: readonly string[], name: string): string | undefined {
  const index = argv.indexOf(name);
  if (index === -1) return undefined;
  const value = argv[index + 1];
  if (value === undefined || value.startsWith("--")) throw new Error(`${name} needs a value.`);
  return value;
}

/** A path relative to the app when it is inside it, else absolute. */
const shown = (root: string, path: string) => {
  const rel = relative(root, path);
  return rel.startsWith("..") ? path : rel;
};

export async function runUpdate(
  root: string,
  argv: readonly string[],
  builder: UpdateBuilder = defaultBuilder,
): Promise<number> {
  const [command, ...rest] = argv;
  try {
    if (command === "keygen") {
      const out = resolve(root, flag(rest, "--out") ?? ".");
      const file = join(out, "updates-private.pem");
      if (existsSync(file)) throw new Error(`${relative(root, file)} exists; move it before generating a new key.`);
      const { privateKey } = generateKeyPairSync("ed25519");
      const pem = privateKey.export({ format: "pem", type: "pkcs8" }).toString();
      mkdirSync(out, { recursive: true });
      writeFileSync(file, pem, { mode: 0o600 });
      console.log(`Wrote ${relative(root, file) || file}. Keep it out of git.`);
      console.log(`Public key for app.json's @flyck/updates/plugin publicKey:\n${rawPublicKey(pem)}`);
      return 0;
    }
    if (command === "publish") {
      const options = readUpdatesEntry(root) ?? {};
      const app = JSON.parse(readFileSync(join(root, "app.json"), "utf8")) as { version?: string };
      const runtimeVersion = flag(rest, "--runtime-version") ?? options.runtimeVersion ?? app.version;
      if (runtimeVersion === undefined)
        throw new Error("Set runtimeVersion in the plugin options, app.json version, or --runtime-version.");
      const keyPath = flag(rest, "--key") ?? process.env.FLYCK_UPDATES_PRIVATE_KEY_FILE;
      const privatePem = keyPath === undefined ? undefined : readFileSync(resolve(root, keyPath), "utf8");
      if (options.publicKey !== undefined) {
        if (privatePem === undefined)
          throw new Error("app.json sets a publicKey, so publishing needs --key <private.pem>.");
        if (rawPublicKey(privatePem) !== options.publicKey)
          throw new Error("The --key does not match app.json's publicKey.");
      }
      const choice = flag(rest, "--platform") ?? "all";
      const platforms: Platform[] = choice === "all" ? ["ios", "android"] : [choice as Platform];
      if (!platforms.every((p) => p === "ios" || p === "android"))
        throw new Error("--platform is ios, android or all.");
      const prebuilt = flag(rest, "--bundle");
      if (prebuilt !== undefined && platforms.length !== 1) throw new Error("--bundle needs one --platform.");
      const out = resolve(root, flag(rest, "--out") ?? "dist/updates");
      const message = flag(rest, "--message");
      const baseUrl = flag(rest, "--base-url");
      const explicitHash = flag(rest, "--framework-hash");
      if (explicitHash !== undefined && prebuilt === undefined)
        throw new Error("--framework-hash only applies with --bundle; a normal publish computes it.");
      for (const platform of platforms) {
        const built =
          prebuilt === undefined
            ? builder.buildBundle(root, platform)
            : {
                bundle: readFileSync(resolve(root, prebuilt)),
                frameworkHash: explicitHash ?? builder.installedFrameworkHash(root, platform),
              };
        const manifest = writeUpdate(
          out,
          {
            ...built,
            runtimeVersion,
            ...(options.schemaVersion === undefined ? {} : { schemaVersion: options.schemaVersion }),
            platform,
            ...(message === undefined ? {} : { message }),
            ...(baseUrl === undefined ? {} : { baseUrl }),
          },
          privatePem,
        );
        console.log(
          `${platform}: update ${manifest.id} for runtime ${runtimeVersion} → ${shown(root, join(out, runtimeVersion, platform, "manifest.json"))}`,
        );
      }
      if (privatePem === undefined)
        console.warn("Published unsigned: apps without a publicKey accept it; set one for production.");
      return 0;
    }
    console.log(USAGE);
    return command === undefined || command === "help" || command === "--help" ? 0 : 1;
  } catch (error) {
    console.error(`flyck update: ${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}
