/** The options of the `@flyck/updates/plugin` entry in app.json. */
export interface UpdatesPluginOptions {
  /** The manifest URL, such as `https://cdn.example.com/updates/1.0.0/ios/manifest.json`. `{platform}` and `{runtimeVersion}` are replaced. */
  url?: string;
  /** The base64 ed25519 public key `flyck update keygen` printed. With it, every update must be signed. */
  publicKey?: string;
  /** The binary's runtime version. Defaults to the app version: bump it whenever native code changes. */
  runtimeVersion?: string;
  /** Exact persistent schema shared by the binary and all rollback-compatible bundles. */
  schemaVersion?: string;
}

const KEYS = ["url", "publicKey", "runtimeVersion", "schemaVersion"] as const;

/** Checks the plugin's options, naming what is wrong. */
export function parseUpdatesOptions(input: unknown): UpdatesPluginOptions {
  if (input === undefined) return {};
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new Error("@flyck/updates/plugin: options must be an object.");
  }
  const record = input as Record<string, unknown>;
  const unknown = Object.keys(record).filter((key) => !(KEYS as readonly string[]).includes(key));
  if (unknown.length > 0) throw new Error(`@flyck/updates/plugin: unknown option ${unknown.join(", ")}.`);
  const options: UpdatesPluginOptions = {};
  for (const key of KEYS) {
    const value = record[key];
    if (value === undefined) continue;
    if (typeof value !== "string" || value.length === 0) {
      throw new Error(`@flyck/updates/plugin: ${key} must be a non-empty string.`);
    }
    options[key] = value;
  }
  if (options.url !== undefined && !/^https?:\/\//.test(options.url)) {
    throw new Error("@flyck/updates/plugin: url must be an http(s) URL.");
  }
  if (options.url?.startsWith("http://") && !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(options.url)) {
    throw new Error("@flyck/updates/plugin: url must use https outside localhost.");
  }
  if (options.publicKey !== undefined) {
    const bytes = Buffer.from(options.publicKey, "base64");
    if (bytes.length !== 32 || bytes.toString("base64") !== options.publicKey) {
      throw new Error("@flyck/updates/plugin: publicKey must be the base64 of a 32-byte ed25519 public key.");
    }
  }
  if (options.runtimeVersion !== undefined && !/^[A-Za-z0-9._+-]+$/.test(options.runtimeVersion)) {
    throw new Error("@flyck/updates/plugin: runtimeVersion may only use letters, digits and . _ + -.");
  }
  if (options.schemaVersion !== undefined && !/^[A-Za-z0-9._+-]+$/.test(options.schemaVersion))
    throw new Error("@flyck/updates/plugin: invalid schemaVersion.");
  return options;
}
