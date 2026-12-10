import { describe, expect, it } from "nitro-ui-harness";
import { createOidcAdapter } from "@flyck/auth/oidc";
import { createBetterAuthAdapter } from "@flyck/auth/better-auth";

// Against the local servers app.json `harness.servers` starts (scripts/auth-oidc.mjs and
// scripts/auth-better.mjs). The OIDC server approves sign-in as `alice` and confirms sign-out by
// itself, and the private (ephemeral) browser session skips iOS's "wants to use … to sign in" alert,
// so no one has to touch the browser sheet.
describe("provider adapters against local servers", () => {
  it("signs in, refreshes and ends the OIDC session", async () => {
    const adapter = createOidcAdapter({
      issuer: "http://localhost:8099",
      clientId: "flyck-lab",
      redirectUri: "chatbench://auth/callback",
      postLogoutRedirectUri: "chatbench://auth/logout",
      allowInsecureLocalhost: true,
      ephemeral: true,
    });
    expect((await adapter.signIn())?.user.sub).toBe("alice");
    expect(await adapter.getToken()).toBeTruthy();
    await adapter.signOut();
    expect(await adapter.getToken()).toBeNull();
    // Two web authentication sheets, sign-in and end-session, take 4 s or more on a cold Simulator.
  }, 20000);
  it("stores Better Auth's cookie and restores the session", async () => {
    const options = {
      baseURL: "http://localhost:8100/api/auth",
      callbackURL: "chatbench://auth/callback",
      allowInsecureLocalhost: true,
    };
    const adapter = createBetterAuthAdapter(options);
    expect((await adapter.signIn({ email: "alice@example.com", password: "local-test-password" }))?.user.email).toBe(
      "alice@example.com",
    );
    expect((await createBetterAuthAdapter(options).getSession())?.user.email).toBe("alice@example.com");
    await adapter.signOut();
    expect(await adapter.getSession()).toBeNull();
  });
});
