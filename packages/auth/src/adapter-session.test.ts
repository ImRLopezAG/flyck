import { afterEach, expect, it } from "vite-plus/test";
import { sessionAdapter } from "./adapter-session";
import { mockBiometrics, type MockBiometrics } from "./mockBiometrics";

let mock: MockBiometrics | undefined;
afterEach(() => {
  mock?.restore();
  mock = undefined;
});

const expired = { user: { id: "ada" }, expiresAt: 1 };

it("an offline cold start keeps the stored session instead of signing out", async () => {
  mock = mockBiometrics();
  let offline = false;
  const make = () =>
    sessionAdapter({
      storageKey: "offline",
      login: async () => ({ session: expired, accessToken: "a", refreshToken: "r" }),
      refresh: async () => {
        if (offline) throw new Error("Auth request failed.");
        return null;
      },
      logout: async () => {},
    });
  await make().signIn();
  offline = true;
  expect(await make().getSession()).toEqual(expired);
  expect([...mock.secureItems.values()].join(" ")).toContain('"refreshToken":"r"');
  offline = false;
  expect(await make().getSession()).toBeNull();
});
