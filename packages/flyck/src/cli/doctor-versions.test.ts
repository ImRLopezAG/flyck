import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { Fixture } from "../../test/doctorFixture";
import { addedLines, doctorLockstep, doctorNitroVersions, doctorPatches } from "./doctor-versions";
import { LOCKSTEP_GROUP, isLockstepPackage, lockstepDrift } from "./lockstep";

const fixtures: Fixture[] = [];
afterEach(() => {
  for (const fixture of fixtures.splice(0)) fixture.remove();
});

function app(dependencies: Record<string, string>) {
  const fixture = new Fixture();
  fixtures.push(fixture);
  fixture.json("package.json", { name: "app", packageManager: "bun@1.4.4", dependencies });
  return fixture;
}

describe("lockstep", () => {
  it("matches the changesets fixed group", () => {
    const config = JSON.parse(
      readFileSync(join(import.meta.dirname, "../../../../.changeset/config.json"), "utf8"),
    ) as {
      fixed: string[][];
    };
    expect(config.fixed).toEqual([[...LOCKSTEP_GROUP]]);
  });

  it("names the packages off flyck's version", () => {
    expect(isLockstepPackage("@flyck/list")).toBe(true);
    expect(isLockstepPackage("create-flyck")).toBe(true);
    expect(isLockstepPackage("flyck-extra")).toBe(false);
    expect(
      lockstepDrift([
        { name: "flyck", version: "1.0.0" },
        { name: "@flyck/ui", version: "1.0.0" },
        { name: "@flyck/list", version: "0.9.0" },
        { name: "react", version: "19.3.0" },
      ]),
    ).toEqual([{ name: "@flyck/list", version: "0.9.0", expected: "1.0.0" }]);
    expect(
      lockstepDrift([
        { name: "@flyck/a", version: "2" },
        { name: "@flyck/b", version: "2" },
        { name: "@flyck/c", version: "1" },
      ]),
    ).toEqual([{ name: "@flyck/c", version: "1", expected: "2" }]);
  });

  it("fails a mismatched @flyck/* package with the command that aligns it, and skips private ones", () => {
    const fixture = app({ flyck: "1.0.0", "@flyck/ui": "1.0.0", "@flyck/style": "1.0.0", "@flyck/list": "0.9.0" });
    fixture.pkg("flyck", "1.0.0");
    fixture.pkg("@flyck/ui", "1.0.0");
    fixture.pkg("@flyck/style", "1.0.0");
    fixture.pkg("@flyck/list", "0.9.0");
    fixture.pkg("@flyck/ts-config", "0.0.0", { private: true });
    expect(doctorLockstep(fixture.root)).toEqual([
      expect.objectContaining({ status: "fail", fix: "bun add @flyck/list@1.0.0" }),
    ]);
    fixture.pkg("@flyck/list", "1.0.0");
    expect(doctorLockstep(fixture.root)).toEqual([expect.objectContaining({ status: "pass" })]);
  });
});

describe("doctorNitroVersions", () => {
  function nitroApp(renderer: string) {
    const fixture = app({
      flyck: "1.0.0",
      "nitro-ui-cli": "0.6.0",
      "nitro-ui-core": "0.6.0",
      "nitro-ui-renderer": renderer,
    });
    fixture.pkg("flyck", "1.0.0", {
      peerDependencies: { "nitro-ui-core": "0.6.0", "nitro-ui-renderer": "0.6.0", "nitro-mmkv": "0.6.0" },
      peerDependenciesMeta: { "nitro-mmkv": { optional: true } },
    });
    fixture.pkg("nitro-ui-cli", "0.6.0", { dependencies: { "nitro-ui-bundler": "0.6.0" } });
    fixture.pkg("nitro-ui-bundler", "0.6.0");
    fixture.pkg("nitro-ui-core", "0.6.0");
    fixture.pkg("nitro-ui-renderer", renderer);
    return fixture;
  }

  it("passes one Nitro UI version that matches flyck's pins, without an optional peer", () => {
    expect(doctorNitroVersions(nitroApp("0.6.0").root).map((entry) => entry.status)).toEqual(["pass", "pass"]);
  });

  it("fails a Nitro UI package on another version, against both flyck's pin and the CLI", () => {
    const checks = doctorNitroVersions(nitroApp("0.6.1").root);
    expect(checks).toEqual([
      expect.objectContaining({
        id: "versions.peers",
        status: "fail",
        message: "nitro-ui-renderer 0.6.1 is installed; flyck 1.0.0 is built against nitro-ui-renderer@0.6.0.",
        fix: "bun add nitro-ui-renderer@0.6.0",
      }),
      expect.objectContaining({
        id: "versions.nitro-ui",
        status: "fail",
        fix: "bun add nitro-ui-renderer@0.6.0",
      }),
    ]);
  });
});

describe("doctorPatches", () => {
  const patch = [
    "diff --git a/src/index.js b/src/index.js",
    "--- a/src/index.js",
    "+++ b/src/index.js",
    "@@ -1,2 +1,2 @@",
    " export const a = 1;",
    "-export const b = 2;",
    "+export const b = 3;",
    "",
  ].join("\n");

  function patched(installed: string, contents: string) {
    const fixture = app({ foo: installed });
    const manifest = JSON.parse(readFileSync(fixture.path("package.json"), "utf8"));
    fixture.json("package.json", { ...manifest, patchedDependencies: { "foo@1.0.0": "patches/foo@1.0.0.patch" } });
    fixture.file("patches/foo@1.0.0.patch", patch);
    fixture.pkg("foo", installed);
    fixture.file("node_modules/foo/src/index.js", contents);
    return fixture;
  }

  it("passes an applied patch on its version", () => {
    expect(doctorPatches(patched("1.0.0", "export const a = 1;\nexport const b = 3;\n").root)).toEqual([
      expect.objectContaining({
        status: "pass",
        message: "1 patchedDependencies match their installed versions and are applied.",
      }),
    ]);
  });

  it("fails a patch whose version is no longer installed, with the command that redoes it", () => {
    const [entry] = doctorPatches(patched("1.1.0", "export const b = 2;\n").root);
    expect(entry).toMatchObject({ status: "fail" });
    expect(entry!.message).toContain('"foo@1.0.0" no longer matches: foo 1.1.0 is installed');
    expect(entry!.fix).toBe("bun patch foo@1.1.0, redo the edits, then bun patch --commit node_modules/foo");
  });

  it("fails a patch the installed copy lacks", () => {
    const [entry] = doctorPatches(patched("1.0.0", "export const a = 1;\nexport const b = 2;\n").root);
    expect(entry).toMatchObject({ status: "fail", fix: "rm -rf node_modules && bun install" });
    expect(entry!.message).toContain("src/index.js lacks its changes");
  });

  it("fails a missing patch file", () => {
    const fixture = patched("1.0.0", "");
    fixture.json("package.json", { name: "app", patchedDependencies: { "foo@1.0.0": "patches/gone.patch" } });
    expect(doctorPatches(fixture.root)[0]).toMatchObject({ status: "fail" });
  });

  it("reads the lines a patch adds per file", () => {
    expect(addedLines(patch)).toEqual(new Map([["src/index.js", ["export const b = 3;"]]]));
  });
});
