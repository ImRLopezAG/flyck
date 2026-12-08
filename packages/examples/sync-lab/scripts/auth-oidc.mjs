// Local OIDC provider for the sync-lab auth adapter tests: `node scripts/auth-oidc.mjs` (Node 22+).
// Client `sync-lab` (public, PKCE, refresh tokens), redirect `myapp://auth/callback`,
// post-logout `myapp://auth/logout`. Sign in on the dev login page with any login.
import Provider from "oidc-provider";

const issuer = "http://localhost:8099";
const redirectUris = ["myapp://auth/callback"];
const postLogoutRedirectUris = ["myapp://auth/logout"];

const provider = new Provider(issuer, {
  clients: [
    {
      client_id: "sync-lab",
      token_endpoint_auth_method: "none",
      application_type: "native",
      grant_types: ["authorization_code", "refresh_token"],
      // oidc-provider rejects a native client's custom scheme without a dot (RFC 8252 asks for a
      // reverse-domain scheme), and checks it before any hook runs. So the client registers a
      // loopback placeholder, carries the app's `myapp://` URIs as extra metadata, and the
      // allowance checks below accept them.
      redirect_uris: ["http://127.0.0.1/unused"],
      dev_redirect_uris: redirectUris,
      dev_post_logout_redirect_uris: postLogoutRedirectUris,
    },
  ],
  extraClientMetadata: {
    properties: ["dev_redirect_uris", "dev_post_logout_redirect_uris"],
    validator(_ctx, key, value) {
      if (value !== undefined && !(Array.isArray(value) && value.every((uri) => typeof uri === "string"))) {
        throw new Error(`${key} must be an array of strings`);
      }
    },
  },
  pkce: { required: () => true },
  scopes: ["openid", "profile", "email", "offline_access"],
  claims: { openid: ["sub"], email: ["email"], profile: ["name"] },
  findAccount: (_ctx, sub) => ({ accountId: sub, claims: () => ({ sub, email: `${sub}@example.com`, name: sub }) }),
  // Short-lived access tokens so the refresh path runs during a test session.
  ttl: { AccessToken: 60, IdToken: 3600, RefreshToken: 86400, Session: 86400, Grant: 86400, Interaction: 600 },
  issueRefreshToken: async (_ctx, client) => client.grantTypeAllowed("refresh_token"),
  // Reuse a grant for the requested scopes; `offline_access` still shows the consent page.
  async loadExistingGrant(ctx) {
    const grant = new ctx.oidc.provider.Grant({
      clientId: ctx.oidc.client.clientId,
      accountId: ctx.oidc.session.accountId,
    });
    grant.addOIDCScope("openid profile email offline_access");
    await grant.save();
    return grant;
  },
  features: { devInteractions: { enabled: true }, rpInitiatedLogout: { enabled: true } },
});

const { prototype } = provider.Client;
const redirectUriAllowed = prototype.redirectUriAllowed;
const postLogoutRedirectUriAllowed = prototype.postLogoutRedirectUriAllowed;
prototype.redirectUriAllowed = function (value) {
  return (this.dev_redirect_uris ?? []).includes(value) || redirectUriAllowed.call(this, value);
};
prototype.postLogoutRedirectUriAllowed = function (value) {
  return (this.dev_post_logout_redirect_uris ?? []).includes(value) || postLogoutRedirectUriAllowed.call(this, value);
};

provider.listen(8099, () => console.log(`OIDC provider on ${issuer}`));
