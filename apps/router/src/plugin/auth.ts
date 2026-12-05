import type { LinkingPluginOptions } from "./linking";

/** The `auth` plugin option, as written in app.json. */
export interface AuthPluginOptions {
  /**
   * The login redirect URL, such as `myapp://auth/callback`: the `callback` the app passes to
   * `openAuthSession`. It never routes, even on the cold start after the app was killed while a
   * sign-in was open, and `nitro-router setup` registers its scheme or domain natively.
   */
  callback?: string;
  // biometric — begin
  /**
   * Why the app uses Face ID, which iOS shows the first time it asks. `setup` writes it as
   * `NSFaceIDUsageDescription`, translated from the i18n catalogs when i18n is configured.
   */
  faceIdUsageDescription?: string;
  // biometric — end
}

const SCHEME = /^([a-z][a-z0-9+.-]*):\/\//i;

/** Validates the `auth` option: a custom-scheme or `https` URL with no query or fragment. */
export function parseAuth(input: unknown): AuthPluginOptions {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new Error(`nitro-router/plugin option "auth" must be an object.`);
  }
  for (const key of Object.keys(input)) {
    if (key !== "callback" && key !== "faceIdUsageDescription") {
      throw new Error(`Unknown nitro-router/plugin option "auth.${key}".`);
    }
  }
  const { callback } = input as { callback?: unknown };
  // biometric — begin
  const { faceIdUsageDescription: usage } = input as { faceIdUsageDescription?: unknown };
  if (usage !== undefined && (typeof usage !== "string" || usage.trim() === "")) {
    throw new Error(`nitro-router/plugin option "auth.faceIdUsageDescription" must be a non-empty string.`);
  }
  // An app may use the auth option for biometrics alone.
  if (callback === undefined && usage !== undefined) return { faceIdUsageDescription: usage as string };
  // biometric — end
  const scheme = typeof callback === "string" ? SCHEME.exec(callback)?.[1]?.toLowerCase() : undefined;
  const valid =
    scheme !== undefined &&
    scheme !== "http" &&
    !/[?#\s]/.test(callback as string) &&
    (scheme !== "https" || hostOf(callback as string) !== undefined);
  if (!valid) {
    throw new Error(
      `nitro-router/plugin option "auth.callback" must be a URL like "myapp://auth/callback" or "https://example.com/auth/callback".`,
    );
  }
  return {
    callback: callback as string,
    // biometric — begin
    ...(usage === undefined ? {} : { faceIdUsageDescription: usage as string }),
    // biometric — end
  };
}

function hostOf(url: string): string | undefined {
  try {
    return new URL(url).hostname || undefined;
  } catch {
    return undefined;
  }
}

/**
 * The `linking` option with the callback's scheme (or, for an `https` callback, its domain)
 * added, so `setup` registers it in Info.plist and the Android intent filters and `doctor`
 * checks it, as a Custom Tab or `ASWebAuthenticationSession` redirect needs.
 */
export function linkingWithAuth(
  linking: LinkingPluginOptions | undefined,
  auth: AuthPluginOptions | undefined,
): LinkingPluginOptions {
  const result: LinkingPluginOptions = { ...linking };
  if (auth?.callback === undefined) return result;
  const scheme = SCHEME.exec(auth.callback)![1]!.toLowerCase();
  const [key, value] =
    scheme === "https" ? (["domains", hostOf(auth.callback)!] as const) : (["schemes", scheme] as const);
  const existing = result[key] ?? [];
  if (!existing.some((entry) => entry.toLowerCase() === value)) result[key] = [...existing, value];
  return result;
}
