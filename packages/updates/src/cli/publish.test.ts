import { generateKeyPairSync, verify, createPublicKey } from "node:crypto";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { buildManifest, rawPublicKey, signManifest, writeUpdate } from "./publish";

const pem = generateKeyPairSync("ed25519").privateKey.export({ format: "pem", type: "pkcs8" }).toString();

describe("buildManifest", () => {
  it("writes the Expo Updates fields with a base64url SHA-256 and a relative asset URL", () => {
    const bundle = Buffer.from("print('hi')");
    const { manifest, assetName } = buildManifest({
      bundle,
      runtimeVersion: "1.0.0",
      platform: "ios",
      frameworkHash: "f",
    });
    expect(manifest.launchAsset.hash).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(manifest.launchAsset.url).toBe(`../../assets/${assetName}`);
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
  });
});
