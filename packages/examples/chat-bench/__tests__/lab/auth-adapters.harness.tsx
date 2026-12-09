import { describe, expect, it } from "nitro-ui-harness";
import { createOidcAdapter } from "@flyck/auth/oidc";
import { createBetterAuthAdapter } from "@flyck/auth/better-auth";

// Run later on signed iOS and Android with the local providers described in docs/auth/adapters.md.
// Complete the native sign-in sheet when each harness scenario opens it.
describe("provider adapters against local servers", () => {
  // Skipped in automated runs: the provider's pages open in a browser tab and a person must sign in,
  // consent and confirm sign-out, and on Android the open tab keeps the next test file from
  // connecting. Run it by hand with `.skip` removed and `--test-timeout 120000`.
  it.skip("signs in, refreshes and ends the OIDC session", async () => {
    const adapter = createOidcAdapter({
      issuer: "http://localhost:8099",
      clientId: "flyck-lab",
      redirectUri: "chatbench://auth/callback",
      postLogoutRedirectUri: "chatbench://auth/logout",
      allowInsecureLocalhost: true,
    });
    expect((await adapter.signIn())?.user.sub).toBeDefined();
    expect(await adapter.getToken()).toBeTruthy();
    await adapter.signOut();
    expect(await adapter.getToken()).toBeNull();
  });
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
