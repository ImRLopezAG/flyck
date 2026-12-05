import { describe, expect, it } from "vite-plus/test";
import { linkingPlugin, LINKING } from "./linking";
import { linkingWithAuth, parseAuth } from "./auth";
import { parseOptions } from "./options";

describe("the auth plugin option", () => {
  it("accepts a callback URL and rejects anything else", () => {
    expect(parseOptions({ auth: { callback: "myapp://auth/callback" } }).auth).toEqual({
      callback: "myapp://auth/callback",
    });
    expect(parseAuth({ callback: "https://example.com/auth/callback" })).toEqual({
      callback: "https://example.com/auth/callback",
    });
    expect(() => parseAuth({ callback: "auth/callback" })).toThrow('"auth.callback"');
    expect(() => parseAuth({ callback: "http://example.com/cb" })).toThrow('"auth.callback"');
    expect(() => parseAuth({ callback: "myapp://auth/callback?x=1" })).toThrow('"auth.callback"');
    expect(() => parseAuth({ callbacks: [] })).toThrow('"auth.callbacks"');
    expect(() => parseAuth("myapp://auth/callback")).toThrow('"auth" must be an object');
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

  it("serves the callback to nitro-router/entry, so it is filtered from the first launch", () => {
    const plugin = linkingPlugin({ schemes: ["myapp"] }, { callback: "myapp://auth/callback" });
    const resolved = (plugin.resolveId as (source: string) => string | null)(LINKING)!;
    expect((plugin.load as (id: string) => string)(resolved)).toBe(
      'export const prefixes = ["myapp://"];\nexport const authCallbacks = ["myapp://auth/callback"];',
    );
  });
});
