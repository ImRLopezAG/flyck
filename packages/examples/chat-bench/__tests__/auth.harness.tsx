import "./app";
import { afterEach, describe, expect, it, waitFor } from "nitro-ui-harness";
import { renderRouter } from "@flyck/testing";
import { mockBiometrics } from "@flyck/auth/testing";
import { routeTree } from "../src/routeTree.gen";
import { auth, startTestSession, TEST_USER } from "../src/lib/session";
import { setAppLock } from "../src/app/modules/hooks/account";
import { getPreferences, setPreference } from "../src/lib/preferences";

// The sign-in gate, sign-out from Settings › Account, and the biometric app lock.

async function open(initialUrl: string) {
  const app = await renderRouter({
    routeTree,
    initialUrl,
    navigationFixes: true,
    linking: { prefixes: ["chatbench://"] },
  });
  await app.settle();
  return app;
}

const path = (app: Awaited<ReturnType<typeof open>>) => app.router.state.location.pathname;

describe("auth", () => {
  afterEach(async () => {
    setPreference("appLock", false);
    await auth.lock?.refresh();
    startTestSession();
    await waitFor(() => expect(auth.state().status).toBe("signedIn"));
  });

  it("sends a signed-out deep link to sign-in, and continues there after", async () => {
    await auth.signOut();
    const app = await open("/chats/maya");
    await waitFor(() => expect(path(app)).toBe("/sign-in"));
    expect(app.router.state.location.search).toEqual({ redirect: "/chats/maya" });
    await expect(auth.signIn({ phone: "555", code: "123456" })).rejects.toThrow("phone number");
    await auth.signIn({ phone: TEST_USER.phone, code: "123456" });
    await waitFor(() => expect(path(app)).toBe("/chats/maya"));
    expect(auth.state().user?.phone).toBe(TEST_USER.phone);
  });

  it("signs out from Settings › Account back to sign-in", async () => {
    const app = await open("/settings/account");
    expect(path(app)).toBe("/settings/account");
    await auth.signOut();
    await waitFor(() => expect(path(app)).toBe("/sign-in"));
    await app.router.navigate({ to: "/chats" });
    await app.settle();
    expect(path(app)).toBe("/sign-in");
  });

  it("locks behind biometrics when the app lock is on, and unlocks on a match", async () => {
    const biometrics = mockBiometrics();
    try {
      await open("/chats");
      expect(await setAppLock(true)).toBe(true);
      expect(getPreferences().appLock).toBe(true);
      auth.lock!.lock();
      expect(auth.lock!.status()).toBe("locked");
      biometrics.next("cancel");
      expect(await auth.lock!.unlock()).toBe("cancel");
      expect(auth.lock!.status()).toBe("locked");
      biometrics.next("success");
      expect(await auth.lock!.unlock()).toBe("success");
      expect(auth.lock!.status()).toBe("unlocked");
      expect(biometrics.prompts.at(-1)).toBe("Unlock Flyck Chat");
    } finally {
      biometrics.restore();
    }
  });
});
