import { afterEach, expect, it, vi } from "vite-plus/test";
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

it("a failed remote logout still signs out locally without rejecting", async () => {
  mock = mockBiometrics();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const adapter = sessionAdapter({
    storageKey: "logout",
    login: async () => ({ session: { user: { id: "ada" }, expiresAt: Date.now() + 3_600_000 }, accessToken: "a" }),
    refresh: async () => null,
    logout: async () => {
      throw new Error("Auth request failed.");
    },
  });
  await adapter.signIn();
  await expect(adapter.signOut()).resolves.toBeUndefined();
  expect(await adapter.getSession()).toBeNull();
  warn.mockRestore();
});
