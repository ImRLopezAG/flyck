// Local OIDC provider for the lab auth adapter tests (__tests__/lab/auth-adapters.harness.tsx): `node scripts/auth-oidc.mjs` (Node 22+).
// Client `flyck-lab` (public, PKCE, refresh tokens), redirect `chatbench://auth/callback`,
// post-logout `chatbench://auth/logout`. Every sign-in is approved at once as the user `alice`, and
// sign-out needs no confirmation, so the test runs without anyone at the browser. Pass
// `--interactive` to get oidc-provider's dev login and consent pages instead.
import Provider from "oidc-provider";

const issuer = "http://localhost:8099";
const interactive = process.argv.includes("--interactive");
const redirectUris = ["chatbench://auth/callback"];
const postLogoutRedirectUris = ["chatbench://auth/logout"];

const provider = new Provider(issuer, {
  clients: [
    {
      client_id: "flyck-lab",
      token_endpoint_auth_method: "none",
      application_type: "native",
      grant_types: ["authorization_code", "refresh_token"],
      // oidc-provider rejects a native client's custom scheme without a dot (RFC 8252 asks for a
      // reverse-domain scheme), and checks it before any hook runs. So the client registers a
      // loopback placeholder, carries the app's `chatbench://` URIs as extra metadata, and the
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
  // Approves every authorization with a fresh grant for all four scopes, `offline_access` included,
  // so the consent page never shows (with `--interactive` only the login page does).
  async loadExistingGrant(ctx) {
    const grant = new ctx.oidc.provider.Grant({
      clientId: ctx.oidc.client.clientId,
      accountId: ctx.oidc.session.accountId,
    });
    grant.addOIDCScope("openid profile email offline_access");
    await grant.save();
    return grant;
  },
  features: {
    devInteractions: { enabled: interactive },
    rpInitiatedLogout: {
      enabled: true,
      // The confirmation page submits itself with "yes, sign out".
      logoutSource: interactive
        ? undefined
        : (ctx, form) => {
            ctx.body = `<!DOCTYPE html><body>${form}<script>
              const form = document.forms[0];
              const yes = Object.assign(document.createElement("input"), { type: "hidden", name: "logout", value: "yes" });
              form.appendChild(yes);
              form.submit();
            </script></body>`;
          },
    },
  },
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

// Approves each sign-in as `alice` and grants the requested scopes without showing a page.
if (!interactive) {
  provider.use(async (ctx, next) => {
    if (ctx.method !== "GET" || !/^\/interaction\/[^/]+$/.test(ctx.path)) return next();
    const details = await provider.interactionDetails(ctx.req, ctx.res);
    if (details.prompt.name === "login") {
      return provider.interactionFinished(
        ctx.req,
        ctx.res,
        { login: { accountId: "alice" } },
        { mergeWithLastSubmission: false },
      );
    }
    const grant = details.grantId
      ? await provider.Grant.find(details.grantId)
      : new provider.Grant({ accountId: details.session.accountId, clientId: details.params.client_id });
    const missing = details.prompt.details;
    if (missing.missingOIDCScope) grant.addOIDCScope(missing.missingOIDCScope.join(" "));
    if (missing.missingOIDCClaims) grant.addOIDCClaims(missing.missingOIDCClaims);
    for (const [indicator, scopes] of Object.entries(missing.missingResourceScopes ?? {}))
      grant.addResourceScope(indicator, scopes.join(" "));
    const grantId = await grant.save();
    return provider.interactionFinished(ctx.req, ctx.res, { consent: { grantId } }, { mergeWithLastSubmission: true });
  });
}

// Loopback only: the app reaches it through the simulator's shared loopback or `adb reverse`.
provider.listen(8099, "127.0.0.1", () => console.log(`OIDC provider on ${issuer}`));
