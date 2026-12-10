// The harness's update server for __tests__/updates.harness.ts, on 127.0.0.1 only. Each route is
// one case the native client must handle: a signed update, a bad signature, a tampered bundle, a
// different runtime version, no update, and an Expo Updates multipart response.
import { createHash, createPrivateKey, generateKeyPairSync, sign } from "node:crypto";

// A key for this test server only; app.json's publicKey is its public half. Never use it to ship.
const TEST_KEY = createPrivateKey(`-----BEGIN PRIVATE KEY-----
MC4CAQAwBQYDK2VwBCIEIPLwnbuqiOLH/aGkXJFvH/6aH+uya4GJVyCADVOK7Yqa
-----END PRIVATE KEY-----
`);
const OTHER_KEY = generateKeyPairSync("ed25519").privateKey;
const PORT = 8123;

const bundleFor = (tag: string) => Buffer.from(`globalThis.__flyckUpdateTag = ${JSON.stringify(tag)};\n`);
const idFor = (tag: string) => {
  const hex = createHash("sha256").update(`update-${tag}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
};
const signature = (bytes: Buffer, key = TEST_KEY) =>
  `sig="${sign(null, bytes, key).toString("base64")}", keyid="main", alg="ed25519"`;

function manifest(kind: string, tag: string, runtimeVersion: string, origin: string): Buffer {
  const hash = createHash("sha256").update(bundleFor(tag)).digest("base64url");
  return Buffer.from(
    JSON.stringify({
      id: idFor(`${kind}-${tag}`),
      createdAt: new Date(0).toISOString(),
      runtimeVersion: kind === "runtime" ? `${runtimeVersion}-other` : runtimeVersion,
      launchAsset: {
        key: tag,
        hash,
        // Relative, as `flyck update publish` writes it; the tampered case serves other bytes.
        url: kind === "absolute" ? `${origin}/assets/${kind}/${tag}.hbc` : `../../../../assets/${kind}/${tag}.hbc`,
        contentType: "application/javascript",
      },
      assets: [],
      metadata: {},
      extra: { flyck: { tag } },
    }),
  );
}

Bun.serve({
  hostname: "127.0.0.1",
  port: PORT,
  fetch(request) {
    const url = new URL(request.url);
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts[0] === "assets") {
      const [, kind, file] = parts;
      const tag = file!.replace(/\.hbc$/, "");
      return new Response(kind === "tampered" ? bundleFor(`${tag}-tampered`) : bundleFor(tag));
    }
    // /<kind>/<tag>/<runtimeVersion>/<platform>/manifest.json[.sig]
    const [kind, tag, runtimeVersion, , file] = parts;
    if (kind === undefined || tag === undefined || runtimeVersion === undefined)
      return new Response("not found", { status: 404 });
    if (kind === "none") return new Response("not found", { status: 404 });
    if (runtimeVersion !== request.headers.get("expo-runtime-version") && !file?.endsWith(".sig")) {
      return new Response("the runtime version in the path and header differ", { status: 400 });
    }
    const body = manifest(kind, tag, decodeURIComponent(runtimeVersion), url.origin);
    if (file === "manifest.json.sig") {
      if (kind === "unsigned") return new Response("not found", { status: 404 });
      return new Response(kind === "badsig" ? signature(body, OTHER_KEY) : signature(body));
    }
    if (kind === "unsigned")
      return new Response(new Uint8Array(body), { headers: { "content-type": "application/json" } });
    if (kind === "expo") {
      const boundary = "flyck-boundary";
      const multipart = Buffer.concat([
        Buffer.from(
          `--${boundary}\r\ncontent-type: application/json\r\ncontent-disposition: form-data; name="manifest"\r\nexpo-signature: ${signature(body)}\r\n\r\n`,
        ),
        body,
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ]);
      return new Response(new Uint8Array(multipart), {
        headers: { "content-type": `multipart/mixed; boundary=${boundary}` },
      });
    }
    // Static hosting: the signature is the sibling .sig file, fetched separately.
    return new Response(new Uint8Array(body), { headers: { "content-type": "application/json" } });
  },
});
console.log(`updates test server on http://127.0.0.1:${PORT}`);
