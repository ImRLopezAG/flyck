import { generateKeyPairSync, verify, createPublicKey } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vite-plus/test";
import {
  buildManifest,
  installedFrameworkHash,
  rawPublicKey,
  runUpdate,
  signManifest,
  writeUpdate,
  type PublishedManifest,
  type UpdateBuilder,
} from "./publish";

const pem = generateKeyPairSync("ed25519").privateKey.export({ format: "pem", type: "pkcs8" }).toString();

describe("buildManifest", () => {
  it("writes the Expo Updates fields with a base64url SHA-256 and a relative asset URL", () => {
    const bundle = Buffer.from("print('hi')");
    const { manifest, assetName } = buildManifest({
      bundle,
      runtimeVersion: "1.0.0",
      schemaVersion: "notes-2",
      platform: "ios",
      frameworkHash: "f",
    });
    expect(manifest.launchAsset.hash).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(manifest.launchAsset.url).toBe(`../../assets/${assetName}`);
    expect(manifest.schemaVersion).toBe("notes-2");
    expect(manifest.runtimeVersion).toBe("1.0.0");
    expect(manifest.extra.flyck.platform).toBe("ios");
  });

  it("uses an absolute asset URL under --base-url", () => {
    const { manifest, assetName } = buildManifest({
      bundle: Buffer.from("x"),
      runtimeVersion: "1",
      platform: "android",
      frameworkHash: "f",
      baseUrl: "https://cdn.example.com/u/",
    });
    expect(manifest.launchAsset.url).toBe(`https://cdn.example.com/u/assets/${assetName}`);
  });
});

describe("signManifest", () => {
  it("signs the exact bytes with ed25519 and matches the raw public key", () => {
    const bytes = Buffer.from('{"id":"a"}');
    const header = signManifest(bytes, pem);
    const sig = /sig="([^"]+)"/.exec(header)![1]!;
    const key = createPublicKey(pem);
    expect(verify(null, bytes, key, Buffer.from(sig, "base64"))).toBe(true);
    expect(verify(null, Buffer.from('{"id":"b"}'), key, Buffer.from(sig, "base64"))).toBe(false);
    expect(Buffer.from(rawPublicKey(pem), "base64")).toHaveLength(32);
    expect(header).toContain('alg="ed25519"');
  });
});

describe("writeUpdate", () => {
  it("writes the static layout and refuses a changed native framework", () => {
    const out = mkdtempSync(join(tmpdir(), "updates-"));
    const first = writeUpdate(
      out,
      { bundle: Buffer.from("one"), runtimeVersion: "2", platform: "ios", frameworkHash: "aaa" },
      pem,
    );
    const manifestPath = join(out, "2", "ios", "manifest.json");
    expect(JSON.parse(readFileSync(manifestPath, "utf8")).id).toBe(first.id);
    expect(existsSync(`${manifestPath}.sig`)).toBe(true);
    expect(existsSync(join(out, "2", "ios", "history", `${first.id}.json`))).toBe(true);
    expect(existsSync(join(out, "assets", `${first.launchAsset.key}.hbc`))).toBe(true);
    expect(() =>
      writeUpdate(out, { bundle: Buffer.from("two"), runtimeVersion: "2", platform: "ios", frameworkHash: "bbb" }, pem),
    ).toThrow(/native framework changed/);
    expect(() =>
      writeUpdate(
        out,
        {
          bundle: Buffer.from("three"),
          runtimeVersion: "2",
          platform: "ios",
          frameworkHash: "aaa",
          schemaVersion: "v2",
        },
        pem,
      ),
    ).toThrow(/schema changed/);
    expect(JSON.parse(readFileSync(manifestPath, "utf8")).id).toBe(first.id);
  });
});

describe("runUpdate publish --bundle", () => {
  const INSTALLED = "a".repeat(64);
  const manifestPath = (root: string) => join(root, "dist", "updates", "3.0.0", "ios", "manifest.json");
  const recorded = (root: string) =>
    (JSON.parse(readFileSync(manifestPath(root), "utf8")) as PublishedManifest).extra.flyck.frameworkHash;

  function app() {
    const root = mkdtempSync(join(tmpdir(), "updates-app-"));
    writeFileSync(join(root, "app.json"), JSON.stringify({ version: "3.0.0" }));
    writeFileSync(join(root, "prebuilt.hbc"), "prebuilt");
    return root;
  }

  function builder(installed = INSTALLED, calls: string[] = []): UpdateBuilder {
    return {
      buildBundle: (_root, platform) => {
        calls.push(`build:${platform}`);
        return { bundle: Buffer.from(`built-${platform}`), frameworkHash: installed };
      },
      installedFrameworkHash: (_root, platform) => {
        calls.push(`hash:${platform}`);
        return installed;
      },
    };
  }

  function publish(root: string, argv: string[], using: UpdateBuilder) {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    return runUpdate(root, ["publish", "--platform", "ios", ...argv], using);
  }

  it("records the installed framework hash without --framework-hash, never 'unknown'", async () => {
    const root = app();
    const calls: string[] = [];
    expect(await publish(root, ["--bundle", "prebuilt.hbc"], builder(INSTALLED, calls))).toBe(0);
    expect(calls).toEqual(["hash:ios"]);
    expect(recorded(root)).toBe(INSTALLED);
  });

  it("lets the next normal publish for the runtime version succeed", async () => {
    const root = app();
    expect(await publish(root, ["--bundle", "prebuilt.hbc"], builder())).toBe(0);
    expect(await publish(root, [], builder())).toBe(0);
    expect(recorded(root)).toBe(INSTALLED);
  });

  it("honours an explicit --framework-hash without computing one", async () => {
    const root = app();
    const calls: string[] = [];
    const given = "b".repeat(64);
    const argv = ["--bundle", "prebuilt.hbc", "--framework-hash", given];
    expect(await publish(root, argv, builder(INSTALLED, calls))).toBe(0);
    expect(calls).toEqual([]);
    expect(recorded(root)).toBe(given);
  });

  it("still refuses a genuine framework change", async () => {
    const root = app();
    expect(await publish(root, ["--bundle", "prebuilt.hbc"], builder())).toBe(0);
    expect(await publish(root, [], builder("c".repeat(64)))).toBe(1);
    expect(await publish(root, ["--bundle", "prebuilt.hbc"], builder("c".repeat(64)))).toBe(1);
    expect(recorded(root)).toBe(INSTALLED);
  });

  it("fails naming --framework-hash when the hash cannot be computed", async () => {
    expect(() => installedFrameworkHash(mkdtempSync(join(tmpdir(), "updates-empty-")), "ios")).toThrow(
      /--framework-hash/,
    );
    const root = app();
    const failing: UpdateBuilder = {
      ...builder(),
      installedFrameworkHash: (r, p) => installedFrameworkHash(join(r, "missing"), p),
    };
    expect(await publish(root, ["--bundle", "prebuilt.hbc"], failing)).toBe(1);
    expect(console.error).toHaveBeenCalledWith(expect.stringMatching(/--framework-hash/));
    expect(existsSync(manifestPath(root))).toBe(false);
  });
});
