import { decodeBase64urlIgnorePadding } from "@oslojs/encoding";
import { authFetch, endpoint, jsonResponse, sessionAdapter, type StoredSession } from "../adapter-session";
import { openAuthSession, pkce } from "../native";

export interface WorkosUser {
  id: string;
  email: string;
  [field: string]: unknown;
}
export interface WorkosOptions {
  clientId: string;
  redirectUri: string;
  storageKey?: string;
  /** Defaults to WorkOS. Override only for a custom API domain or local tests. */
  apiUrl?: string;
  allowInsecureLocalhost?: boolean;
}

/** AuthKit's public-client PKCE flow. No client secret belongs in a native app. */
export function createWorkosAdapter(options: WorkosOptions) {
  const base = endpoint(options.apiUrl ?? "https://api.workos.com", options.allowInsecureLocalhost).replace(/\/$/, "");
  const exchange = async (
    body: Record<string, string>,
    previous?: StoredSession<WorkosUser>,
  ): Promise<StoredSession<WorkosUser> | null> => {
    const response = await authFetch(`${base}/user_management/authenticate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...body, client_id: options.clientId }),
    });
    if (previous && [400, 401].includes(response.status)) {
      const data = await response.json().catch(() => ({}));
      if (["invalid_grant", "invalid_refresh_token"].includes(data.error)) return null;
      throw new Error("WorkOS rejected the refresh.");
    }
    const data = await jsonResponse(response);
    if (
      typeof data.access_token !== "string" ||
      typeof data.refresh_token !== "string" ||
      typeof data.user?.id !== "string" ||
      typeof data.user?.email !== "string"
    )
      throw new Error("Invalid WorkOS session response.");
    // Expiry is only a refresh hint; the resource server validates the access token.
    let expiresAt = Date.now() + 60_000;
    try {
      const payload = JSON.parse(String.fromCharCode(...decodeBase64urlIgnorePadding(data.access_token.split(".")[1])));
      if (typeof payload.exp === "number" && Number.isFinite(payload.exp)) expiresAt = payload.exp * 1000;
    } catch {
      /* An opaque token is refreshed conservatively. */
    }
    return {
      session: { user: data.user, expiresAt },
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
    };
  };
  return sessionAdapter<WorkosUser>({
    storageKey: options.storageKey ?? `nitro-router.workos:${base}:${options.clientId}`,
    async login() {
      const pair = pkce();
      const state = pkce().verifier;
      const url = new URL(`${base}/user_management/authorize`);
      url.search = new URLSearchParams({
        provider: "authkit",
        response_type: "code",
        client_id: options.clientId,
        redirect_uri: options.redirectUri,
        state,
        code_challenge: pair.challenge,
        code_challenge_method: "S256",
      }).toString();
      const result = await openAuthSession(url.toString(), { callback: options.redirectUri });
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
        throw new Error("Invalid WorkOS callback state.");
      if (callback.searchParams.has("error")) throw new Error("WorkOS sign-in was refused.");
      if (callback.searchParams.getAll("code").length !== 1 || !callback.searchParams.get("code"))
        throw new Error("Missing WorkOS authorization code.");
      return exchange({
        grant_type: "authorization_code",
        code: callback.searchParams.get("code")!,
        code_verifier: pair.verifier,
      });
    },
    refresh: (stored) =>
      stored.refreshToken
        ? exchange({ grant_type: "refresh_token", refresh_token: stored.refreshToken }, stored)
        : Promise.resolve(null),
    // The native session is removed first. Server-side revocation belongs to the app's backend.
    logout: async () => {},
  });
}
