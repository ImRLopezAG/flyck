import { describe, expect, it } from "vite-plus/test";
import { linkingPlugin, LINKING } from "flyck/plugin";
import flyckAuth, { linkingWithAuth, parseAuth } from "./auth";
import { parseOptions } from "flyck/cli-kit";

describe("the @flyck/auth/plugin entry", () => {
  it("accepts a callback URL and rejects anything else", () => {
    expect(parseAuth({ callback: "myapp://auth/callback" })).toEqual({ callback: "myapp://auth/callback" });
    expect(parseAuth(undefined)).toEqual({});
    expect(() => parseOptions({ auth: { callback: "myapp://auth/callback" } })).toThrow(
      'flyck/plugin option "auth" belongs to the @flyck/auth/plugin entry',
    );
    expect(parseAuth({ callback: "https://example.com/auth/callback" })).toEqual({
      callback: "https://example.com/auth/callback",
    });
    expect(() => parseAuth({ callback: "auth/callback" })).toThrow('"callback"');
    expect(() => parseAuth({ callback: "http://example.com/cb" })).toThrow('"callback"');
    expect(() => parseAuth({ callback: "myapp://auth/callback?x=1" })).toThrow('"callback"');
    expect(() => parseAuth({ callbacks: [] })).toThrow('Unknown @flyck/auth/plugin option "callbacks"');
    expect(() => parseAuth("myapp://auth/callback")).toThrow("@flyck/auth/plugin options must be an object");
  });

  it("adds the callback's scheme or domain to what setup and doctor write natively", () => {
    expect(linkingWithAuth({ schemes: ["myapp"] }, { callback: "myapp://auth/callback" })).toEqual({
      schemes: ["myapp"],
    });
    expect(linkingWithAuth({ schemes: ["myapp"] }, { callback: "com.example.login://cb" })).toEqual({
      schemes: ["myapp", "com.example.login"],
    });
    expect(linkingWithAuth(undefined, { callback: "https://example.com/auth/callback" })).toEqual({
      domains: ["example.com"],
    });
    expect(linkingWithAuth({ schemes: ["myapp"] }, undefined)).toEqual({ schemes: ["myapp"] });
  });

  it("serves the callback to flyck/entry, so it is filtered from the first launch", () => {
    const context = { root: "/tmp/flyck-auth-test", platform: "ios" };
    flyckAuth(context, { callback: "myapp://auth/callback" });
    const plugin = linkingPlugin(context, { schemes: ["myapp"] });
    const resolved = (plugin.resolveId as (source: string) => string | null)(LINKING)!;
    expect((plugin.load as (id: string) => string)(resolved)).toBe(
      'export const prefixes = ["myapp://"];\nexport const authCallbacks = ["myapp://auth/callback"];',
    );
  });
});
