import { describe, expect, it } from "nitro-ui-harness";
import { pkce, pkceChallenge, secureStore } from "nitro-router/auth";

// The native auth pieces against the real Keychain and Android Keystore. Scenarios that need a
// person or a relaunch are run by hand on iOS and Android; see the plan's U62:
// - a value set before a relaunch is read back after it;
// - openAuthSession against a local page resolves with its callback URL, and to 'cancel' when
//   the sheet (iOS) or the Custom Tab (Android) is closed;
// - on Android the callback redirect, delivered to the activity, never shows as a screen.

describe("secureStore", () => {
  it("sets, reads back, overwrites and deletes a value", async () => {
    await secureStore.delete("lab.secure");
    expect(await secureStore.get("lab.secure")).toBe(undefined);
    await secureStore.set("lab.secure", "token-1");
    expect(await secureStore.get("lab.secure")).toBe("token-1");
    await secureStore.set("lab.secure", "token-2 ✓");
    expect(await secureStore.get("lab.secure")).toBe("token-2 ✓");
    await secureStore.delete("lab.secure");
    expect(await secureStore.get("lab.secure")).toBe(undefined);
  });
});

describe("pkce", () => {
  it("matches the RFC 7636 test vector and draws verifiers from the native random source", () => {
    expect(pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe(
      "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
    );
    const pair = pkce();
    expect(pair.verifier.length).toBe(43);
    expect(pair.challenge).toBe(pkceChallenge(pair.verifier));
  });
});
