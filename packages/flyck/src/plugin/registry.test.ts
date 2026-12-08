import { describe, expect, it } from "vite-plus/test";
import {
  contributeFooter,
  contributeLinking,
  declareOptionKeys,
  footerContributions,
  injectRegistration,
  linkingContributions,
  mergeLinking,
  ownedOptionKeys,
} from "./registry";

let next = 0;
/** A fresh bundler context, so tests never share registry state. */
const context = (platform: string | undefined = "ios") => ({ root: `/tmp/flyck-registry-${next++}`, platform });
const tree = { importPath: (file: string) => `./${file}` };

describe("the build registry", () => {
  it("renders footer contributions sorted by package name, whatever order they register in", () => {
    const ctx = context();
    contributeFooter(ctx, "@flyck/notifications", () => ({ register: { toastRoot: "typeof rootRouteImport" } }));
    contributeFooter(ctx, "@flyck/auth", () => ({
      imports: [`import type { RootAuth } from '@flyck/auth'`],
      register: { auth: "RootAuth<typeof rootRouteImport>" },
    }));
    expect(footerContributions(ctx, tree)).toEqual([
      {
        packageName: "@flyck/auth",
        imports: [`import type { RootAuth } from '@flyck/auth'`],
        register: { auth: "RootAuth<typeof rootRouteImport>" },
      },
      { packageName: "@flyck/notifications", imports: [], register: { toastRoot: "typeof rootRouteImport" } },
    ]);
  });

  it("skips a contribution that has nothing to add this generation", () => {
    const ctx = context();
    contributeFooter(ctx, "@flyck/flags", () => undefined);
    expect(footerContributions(ctx, tree)).toEqual([]);
  });

  it("fails when two packages contribute the same Register key, naming both", () => {
    const ctx = context();
    contributeFooter(ctx, "@flyck/auth", () => ({ register: { auth: "A" } }));
    contributeFooter(ctx, "@acme/auth", () => ({ register: { auth: "B" } }));
    expect(() => footerContributions(ctx, tree)).toThrow(
      'Register key "auth" is contributed by both @acme/auth and @flyck/auth.',
    );
  });

  it("fails when a package claims a core Register key", () => {
    const ctx = context();
    contributeFooter(ctx, "@acme/router", () => ({ register: { router: "X" } }));
    expect(() => footerContributions(ctx, tree)).toThrow(
      'Register key "router" is contributed by both flyck and @acme/router.',
    );
  });

  it("lets a package's repeat contribution replace its earlier one", () => {
    const ctx = context();
    contributeFooter(ctx, "@flyck/auth", () => ({ register: { auth: "A" } }));
    contributeFooter(ctx, "@flyck/auth", () => ({ register: { auth: "B" } }));
    expect(footerContributions(ctx, tree)).toEqual([
      { packageName: "@flyck/auth", imports: [], register: { auth: "B" } },
    ]);
  });

  it("keeps each platform's contributions apart, so building iOS then Android raises no duplicate", () => {
    const root = `/tmp/flyck-registry-${next++}`;
    for (const platform of ["ios", "android"]) {
      contributeFooter({ root, platform }, "@flyck/auth", () => ({ register: { auth: platform } }));
      declareOptionKeys({ root, platform }, "@flyck/auth", { routeOptions: ["auth"] });
    }
    expect(footerContributions({ root, platform: "ios" }, tree)[0]!.register).toEqual({ auth: "ios" });
    expect(footerContributions({ root, platform: "android" }, tree)[0]!.register).toEqual({ auth: "android" });
    expect(ownedOptionKeys({ root, platform: "android" })).toEqual(new Map([["auth", "@flyck/auth"]]));
  });

  it("fails when two packages own the same route option, naming both", () => {
    const ctx = context();
    declareOptionKeys(ctx, "@flyck/auth", { routeOptions: ["auth", "biometric"] });
    declareOptionKeys(ctx, "@acme/lock", { routeOptions: ["biometric"] });
    expect(() => ownedOptionKeys(ctx)).toThrow('Route option "biometric" is owned by both @acme/lock and @flyck/auth.');
  });

  it("merges linking contributions: schemes and domains route, callbacks never route", () => {
    const ctx = context();
    contributeLinking(ctx, "@flyck/auth", { callbacks: ["myauth://auth/callback", "https://id.example.com/cb"] });
    contributeLinking(ctx, "@acme/share", { schemes: ["acme"], domains: ["share.example.com"] });
    const contributed = linkingContributions(ctx);
    expect(contributed).toEqual({
      schemes: ["acme"],
      domains: ["share.example.com"],
      callbacks: ["https://id.example.com/cb", "myauth://auth/callback"],
    });
    // Native registration: the app's own entries, then the contributions and each callback's scheme or domain.
    expect(mergeLinking({ schemes: ["myapp"] }, contributed)).toEqual({
      schemes: ["myapp", "acme", "myauth"],
      domains: ["share.example.com", "id.example.com"],
    });
  });

  it("does not repeat a scheme the app already lists", () => {
    expect(
      mergeLinking({ schemes: ["MyApp"] }, { schemes: [], domains: [], callbacks: ["myapp://auth/callback"] }),
    ).toEqual({
      schemes: ["MyApp"],
    });
  });
});

describe("injectRegistration", () => {
  it("prepends the package's registration import to the router entry only", () => {
    const root = "/tmp/flyck-inject";
    const plugin = injectRegistration({ root }, "@flyck/auth");
    const transform = plugin.transform as (code: string, id: string) => { code: string } | null;
    expect(transform("export {}", `${root}/src/router.tsx?x`)?.code).toBe(`import "@flyck/auth/register";\nexport {}`);
    expect(transform("export {}", `${root}/src/other.tsx`)).toBeNull();
  });

  it("can inject another module and follows a custom srcDirectory", () => {
    const root = "/tmp/flyck-inject";
    const plugin = injectRegistration({ root }, "flyck/db", { module: "virtual:flyck/db", srcDirectory: "app" });
    const transform = plugin.transform as (code: string, id: string) => { code: string } | null;
    expect(transform("x", `${root}/app/router.tsx`)?.code).toBe(`import "virtual:flyck/db";\nx`);
  });
});

describe("a symlinked app root", () => {
  it("shares one set of entries with its real path", async () => {
    const { mkdtempSync, rmSync, symlinkSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const real = mkdtempSync(join(tmpdir(), "flyck-real-"));
    const link = `${real}-link`;
    symlinkSync(real, link, "dir");
    try {
      contributeFooter({ root: link, platform: "ios" }, "@flyck/auth", () => ({ register: { auth: "A" } }));
      expect(footerContributions({ root: real, platform: "ios" }, tree).map((entry) => entry.packageName)).toEqual([
        "@flyck/auth",
      ]);
    } finally {
      rmSync(link, { force: true });
      rmSync(real, { recursive: true, force: true });
    }
  });
});
