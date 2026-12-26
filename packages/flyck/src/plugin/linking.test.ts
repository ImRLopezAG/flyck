import { describe, expect, it } from "vite-plus/test";
import { linkingPlugin, LINKING, parseLinking } from "./linking";

describe("parseLinking", () => {
  it("accepts schemes and domains, without duplicates", () => {
    expect(parseLinking({ schemes: ["myapp", "myapp"], domains: ["example.com"] })).toEqual({
      schemes: ["myapp"],
      domains: ["example.com"],
    });
  });

  it("treats entries differing only in case as duplicates, keeping the first spelling", () => {
    expect(parseLinking({ schemes: ["myapp", "MyApp"], domains: ["example.com", "EXAMPLE.com"] })).toEqual({
      schemes: ["myapp"],
      domains: ["example.com"],
    });
  });

  it("rejects text that is not a plain scheme or host name, naming the entry", () => {
    expect(() => parseLinking({ schemes: ['myapp"/><string>x'] })).toThrow("linking.schemes entry");
    expect(() => parseLinking({ schemes: ["https"] })).toThrow("linking.schemes entry");
    expect(() => parseLinking({ domains: ["example.com/path"] })).toThrow("linking.domains entry");
    expect(() => parseLinking({ domains: ["<host>"] })).toThrow("linking.domains entry");
    expect(() => parseLinking({ hosts: [] })).toThrow('"linking.hosts"');
    expect(() => parseLinking({ schemes: "myapp" })).toThrow("linking.schemes must be an array");
  });
});

describe("linkingPlugin", () => {
  it("serves the prefixes of the schemes and domains", async () => {
    const plugin = linkingPlugin({ root: "/tmp/flyck-linking-test" }, { schemes: ["myapp"], domains: ["example.com"] });
    const resolved = (plugin.resolveId as (source: string) => string | null)(LINKING)!;
    expect((plugin.load as (id: string) => string)(resolved)).toBe(
      'export const prefixes = ["myapp://","https://example.com"];\nexport const authCallbacks = [];',
    );
  });
});
