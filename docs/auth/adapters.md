# Native auth adapters

Import `createOidcAdapter` from `flyck/auth/oidc`, `createWorkosAdapter` from `flyck/auth/workos`, or `createBetterAuthAdapter` / `nativeClient` from `flyck/auth/better-auth`. Pass an adapter to `createAuth` from `flyck/auth`, then pass that auth object to the root route. Each provider has its own export; the router core imports none of them.

Adapters persist credentials exclusively through `secureStore`. Sessions exposed to the router contain the user and expiry, never credentials. Concurrent refresh calls share a request; session mutations run in order so logout clears any completed refresh. A transient network error preserves credentials for retry. A revoked refresh clears the session. HTTP uses isolated native clients, with cookies, caching and redirects disabled. Provider error bodies and transport errors never reach logs through adapter errors.

## OIDC

```ts
import { createAuth } from "flyck/auth";
import { createOidcAdapter } from "flyck/auth/oidc";

const auth = createAuth(
  createOidcAdapter({
    issuer: "https://identity.example.com",
    clientId: "native-public-client",
    redirectUri: "myapp://auth/callback",
    postLogoutRedirectUri: "myapp://auth/logout",
  }),
);
```

Configure a public client with authorization-code + S256 PKCE, no client secret, and the exact callback URLs. The adapter discovers endpoints, verifies RS256 and ES256 ID-token signatures against the discovered JWKS, checks issuer, audience, authorized party, expiry and nonce, refreshes tokens and uses the provider's end-session endpoint. The user's `id` is mapped from `sub` so default router telemetry identification works. Providers must issue RS256 ID tokens with RSA keys of at least 2048 bits or ES256 ID tokens with P-256 keys. Other signing algorithms are rejected. Scopes default to `openid profile email offline_access`; override `scopes` for providers that need different grants. Sign-out always deletes local credentials; provider logout needs both end-session metadata and `postLogoutRedirectUri`.

### Auth.js

Auth.js normally consumes OAuth providers; it is not itself an OIDC issuer. Use this adapter only when your backend actually exposes OIDC discovery, JWKS, code exchange and refresh endpoints. Otherwise implement the small `AuthAdapter` interface against your backend. No Auth.js-specific adapter is bundled.

## WorkOS AuthKit

WorkOS explicitly supports public native clients without a secret: its [PKCE reference](https://workos.com/docs/reference/authkit/authentication/get-authorization-url/pkce) says to provide a challenge when authorizing and a verifier instead of a client secret when exchanging the code. The [code exchange reference](https://workos.com/docs/reference/authkit/authentication/code) makes `client_secret` optional and requires `code_verifier` when it is absent. Checked December 5, 2026.

```ts
createWorkosAdapter({ clientId: "client_...", redirectUri: "myapp://auth/callback" });
```

The adapter uses AuthKit's authorization endpoint, public-client PKCE code exchange and rotating refresh tokens. WorkOS returns an access token and authoritative user in the HTTPS exchange, not an OIDC ID token, so no OIDC nonce is applicable. The access token is opaque to the adapter except for an expiry hint; the resource server must validate it. Sign-out clears this device's credentials. Revoke all remote sessions through your backend if your application requires that behavior. No WorkOS test tenant or credentials were used during implementation.

## Better Auth

Install `better-auth` in the app. It is an optional peer dependency. The adapter uses the actual `better-auth/client` plugin interface and Better Auth's cookie parser, modelled on the upstream Expo client. Email/password and social sign-in are supported. For social sign-in, the server must install `@better-auth/expo` for its authorization proxy and trust the app's scheme. The native client supplies `expo-origin` and `x-skip-oauth-proxy` headers. Backend OAuth state, nonce and PKCE validation remain the server's responsibility; the native client additionally binds the returned cookie to a random callback state.

```ts
createBetterAuthAdapter({
  baseURL: "https://example.com/api/auth",
  callbackURL: "myapp://auth/callback",
});
// Or install nativeClient(theSameOptions) in your own createAuthClient({ plugins: [...] }).
```

`getToken()` returns Better Auth's session token. Use it only with a backend configured to accept that token (for example Better Auth's bearer plugin); it is not a JWT access token. `nativeClient` adds `getCookie()` for cookie-authenticated API requests. Cookie renewal from `Set-Cookie` is persisted securely; expired/deleted cookies are dropped. App code must not log these return values.

## Local verification

Node tests run local HTTP mock servers for discovery, signed ID tokens, code exchange, refresh and Better Auth cookies; they never call vendors. `allowInsecureLocalhost: true` permits only HTTP loopback hosts for development. Each instance can set `storageKey` to isolate accounts.

For later device checks, run an OIDC provider on port 8099 with client `flyck-lab`, short-lived access tokens, refresh enabled and the two `chatbench://auth/...` redirects. Run Better Auth on port 8100 with an Alice test account (`alice@example.com`, `local-test-password`). Forward those ports for Android. Finish login, refresh after expiry and sign out. Check cancellation and callback rejection, restart to verify secure restoration, and verify no callback appears as a screen. Run `auth-adapters.harness.tsx` on Android and iOS. Unsigned simulator builds have no Keychain entitlement, so there `secureStore` falls back to a file in Application Support (simulator builds only; deleted once the Keychain answers); biometric-protected items have no fallback and need a signed build. Node tests cover storage logic. Real WorkOS sign-in remains a separate acceptance check with a test tenant.

### Local test servers

The chat-bench example ships both servers as dev-only scripts, and lists them under `harness.servers` in its `app.json`, so `nitro-ui test` starts them (and, on Android, forwards their ports) for every run:

```sh
cd packages/examples/chat-bench
# Both the OIDC and Better Auth tests run; the harness starts their servers.
bunx nitro-ui test --platform android --test-timeout 120000 auth-adapters
# Or run them by hand, for example while driving the app yourself:
bun run auth:oidc     # oidc-provider on http://localhost:8099 (Node 22+)
bun run auth:better   # Better Auth on http://localhost:8100 (needs Bun)
adb reverse tcp:8099 tcp:8099; adb reverse tcp:8100 tcp:8100
```

The OIDC test opens the provider's pages in a browser tab: sign in with any login and password, press **Continue** on the authorize page (requesting `offline_access` always asks for consent), and press **Yes, sign me out** when the test ends the session. The longer test timeout leaves time for that. Stop the servers by their ports when done (`kill $(lsof -tiTCP:8099 -sTCP:LISTEN)`, and the same for 8100).

oidc-provider rejects a native client's custom scheme without a dot (RFC 8252 asks for a reverse-domain scheme such as `com.example.app:`), and it checks `redirect_uris` before any configuration hook runs. So `scripts/auth-oidc.mjs` registers a loopback placeholder redirect, carries the `chatbench://` URIs as `extraClientMetadata`, and extends `provider.Client.prototype.redirectUriAllowed` and `postLogoutRedirectUriAllowed` to accept them. A real app should use a reverse-domain scheme and needs none of this.
