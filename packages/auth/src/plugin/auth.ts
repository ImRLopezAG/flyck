import type { Plugin } from "rolldown";
import type { LinkingPluginOptions } from "flyck/plugin";
import {
  contributeLinking,
  mergeLinking,
  contributeFooter,
  declareOptionKeys,
  injectRegistration,
  type BuildContext,
} from "flyck/plugin";

/** The app.json entry these options belong to. */
export const AUTH_ENTRY = "@flyck/auth/plugin";

/** The options of the `@flyck/auth/plugin` entry in app.json. */
export interface AuthPluginOptions {
  /**
   * The login redirect URL, such as `myapp://auth/callback`: the `callback` the app passes to
   * `openAuthSession`. It never routes, even on the cold start after the app was killed while a
   * sign-in was open, and `flyck setup` registers its scheme or domain natively.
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

/**
 * Validates the `@flyck/auth/plugin` options: `callback` is a custom-scheme or `https` URL with no
 * query or fragment. An entry listed with no options sets nothing.
 */
export function parseAuth(input: unknown): AuthPluginOptions {
  if (input === undefined) return {};
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new Error(`${AUTH_ENTRY} options must be an object.`);
  }
  for (const key of Object.keys(input)) {
    if (key !== "callback" && key !== "faceIdUsageDescription") {
      throw new Error(`Unknown ${AUTH_ENTRY} option "${key}".`);
    }
  }
  const { callback } = input as { callback?: unknown };
  // biometric — begin
  const { faceIdUsageDescription: usage } = input as { faceIdUsageDescription?: unknown };
  if (usage !== undefined && (typeof usage !== "string" || usage.trim() === "")) {
    throw new Error(`${AUTH_ENTRY} option "faceIdUsageDescription" must be a non-empty string.`);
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
      `${AUTH_ENTRY} option "callback" must be a URL like "myapp://auth/callback" or "https://example.com/auth/callback".`,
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
  return mergeLinking(linking, {
    schemes: [],
    domains: [],
    callbacks: auth?.callback === undefined ? [] : [auth.callback],
  });
}

/**
 * The `@flyck/auth/plugin` bundler plugin. It adds the login callback to the app's linking as a
 * URL that never routes, even on the cold start after the app was killed mid sign-in.
 */
export default function flyckAuth(context: BuildContext, input?: unknown): Plugin[] {
  const options = parseAuth(input);
  contributeLinking(context, "@flyck/auth", {
    callbacks: options.callback === undefined ? [] : [options.callback],
  });
  declareOptionKeys(context, "@flyck/auth", { routeOptions: ["biometric"], rootOptions: ["auth", "biometric"] });
  contributeFooter(context, "@flyck/auth", () => ({
    imports: ['import type { RootAuth } from "@flyck/auth"', 'import "@flyck/auth/register"'],
    register: { auth: "RootAuth<typeof rootRouteImport>" },
  }));
  return [injectRegistration(context, "@flyck/auth")];
}
