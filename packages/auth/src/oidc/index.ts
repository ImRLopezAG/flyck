import { authFetch, endpoint, jsonResponse, sessionAdapter, type StoredSession } from "../adapter-session";
import { Platform } from "nitro-ui-core";
import { openAuthSession, pkce } from "../native";
import { verifyIdToken, type OidcUser } from "./token";
export type { OidcUser } from "./token";

export interface OidcOptions {
  issuer: string;
  clientId: string;
  redirectUri: string;
  postLogoutRedirectUri?: string;
  scopes?: string[];
  storageKey?: string;
  /** Only HTTP loopback hosts are allowed. Never enable in production. */
  allowInsecureLocalhost?: boolean;
  /**
   * The user signs in every time. On iOS sign-in and sign-out open in a private browser session: no
   * cookies shared with Safari and no "wants to use … to sign in" alert. Android's Custom Tabs have
   * no private session and share the browser's cookies, so there the sign-in request carries
   * `prompt=login`, which asks the provider to show its login form even when the browser has a session.
   */
  ephemeral?: boolean;
}

/** Seconds an access token is taken to last when the token response gives no `expires_in`. */
const DEFAULT_EXPIRES_IN = 3600;

export function createOidcAdapter(options: OidcOptions) {
  endpoint(options.issuer, options.allowInsecureLocalhost);
  const issuer = options.issuer;
  let discovery: Promise<any> | undefined;
  const discover = () =>
    (discovery ??= (async () => {
      const metadata = await jsonResponse(
        await authFetch(`${issuer.replace(/\/$/, "")}/.well-known/openid-configuration`),
      );
      if (metadata.issuer !== issuer) throw new Error("OIDC issuer mismatch.");
      for (const key of ["authorization_endpoint", "token_endpoint", "jwks_uri"])
        endpoint(metadata[key], options.allowInsecureLocalhost);
      if (metadata.end_session_endpoint) endpoint(metadata.end_session_endpoint, options.allowInsecureLocalhost);
      return metadata;
    })().catch((error: unknown) => {
      discovery = undefined;
      throw error;
    }));
  const exchange = async (
    params: Record<string, string>,
    nonce?: string,
    previous?: StoredSession<OidcUser>,
  ): Promise<StoredSession<OidcUser> | null> => {
    const metadata = await discover();
    const response = await authFetch(metadata.token_endpoint, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ ...params, client_id: options.clientId }).toString(),
    });
    if (!response.ok && previous && [400, 401].includes(response.status)) {
      const body = await response.json().catch(() => ({}));
      if (body.error === "invalid_grant") return null;
    }
    const data = await jsonResponse(response);
    // expires_in is only RECOMMENDED (RFC 6749 §5.1), and some providers send it as a string.
    const expiresIn =
      data.expires_in === undefined || data.expires_in === null ? DEFAULT_EXPIRES_IN : Number(data.expires_in);
    if (
      typeof data.access_token !== "string" ||
      data.token_type?.toLowerCase() !== "bearer" ||
      (typeof data.expires_in !== "number" && typeof data.expires_in !== "string" && data.expires_in != null) ||
      !Number.isFinite(expiresIn) ||
      expiresIn <= 0 ||
      (data.refresh_token !== undefined && typeof data.refresh_token !== "string")
    )
      throw new Error("Invalid OIDC token response.");
    const user = data.id_token
      ? await verifyIdToken(data.id_token, {
          issuer,
          clientId: options.clientId,
          jwksUri: metadata.jwks_uri,
          nonce: nonce ?? previous?.nonce,
          allowMissingNonce: previous !== undefined,
        })
      : previous?.session.user;
    if (!user || (previous && user.sub !== previous.session.user.sub)) throw new Error("Invalid OIDC token response.");
    return {
      session: { user, expiresAt: Date.now() + expiresIn * 1000 },
      accessToken: data.access_token,
      refreshToken: data.refresh_token ?? previous?.refreshToken,
      idToken: data.id_token ?? previous?.idToken,
      nonce: nonce ?? previous?.nonce,
    };
  };
  return sessionAdapter<OidcUser>({
    storageKey: options.storageKey ?? `flyck.oidc:${issuer}:${options.clientId}`,
    async login() {
      const metadata = await discover();
      const pair = pkce();
      const state = pkce().verifier;
      const nonce = pkce().verifier;
      const url = new URL(metadata.authorization_endpoint);
      url.search = new URLSearchParams({
        response_type: "code",
        client_id: options.clientId,
        redirect_uri: options.redirectUri,
        scope: [...new Set(["openid", ...(options.scopes ?? ["profile", "email", "offline_access"])])].join(" "),
        state,
        nonce,
        code_challenge: pair.challenge,
        code_challenge_method: "S256",
        // Custom Tabs ignore `ephemeral`; asking the provider for a fresh login matches iOS.
        ...(options.ephemeral && Platform.OS === "android" ? { prompt: "login" } : {}),
      }).toString();
      const result = await openAuthSession(url.toString(), {
        callback: options.redirectUri,
        ephemeral: options.ephemeral,
      });
      if (result === "cancel") return null;
      const callback = new URL(result);
      const expected = new URL(options.redirectUri);
      if (
        callback.protocol !== expected.protocol ||
        callback.host !== expected.host ||
        callback.pathname !== expected.pathname ||
        callback.hash ||
        callback.searchParams.getAll("state").length !== 1 ||
        callback.searchParams.get("state") !== state
      )
        throw new Error("Invalid OAuth callback state.");
      if (callback.searchParams.has("error")) throw new Error("Sign-in was refused.");
      if (callback.searchParams.getAll("code").length !== 1 || !callback.searchParams.get("code"))
        throw new Error("Missing authorization code.");
      return exchange(
        {
          grant_type: "authorization_code",
          code: callback.searchParams.get("code")!,
          code_verifier: pair.verifier,
          redirect_uri: options.redirectUri,
        },
        nonce,
      );
    },
    refresh: (stored) =>
      stored.refreshToken
        ? exchange({ grant_type: "refresh_token", refresh_token: stored.refreshToken }, undefined, stored)
        : Promise.resolve(null),
    async logout(stored) {
      const metadata = await discover();
      if (!metadata.end_session_endpoint || !stored?.idToken || !options.postLogoutRedirectUri) return;
      const state = pkce().verifier;
      const url = new URL(metadata.end_session_endpoint);
      url.search = new URLSearchParams({
        id_token_hint: stored.idToken,
        post_logout_redirect_uri: options.postLogoutRedirectUri,
        state,
      }).toString();
      const result = await openAuthSession(url.toString(), {
        callback: options.postLogoutRedirectUri,
        ephemeral: options.ephemeral,
      });
      if (result !== "cancel" && new URL(result).searchParams.get("state") !== state)
        throw new Error("Invalid logout state.");
    },
  });
}
