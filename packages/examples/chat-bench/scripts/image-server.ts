// A harness server (app.json `harness.servers`) for __tests__/lab/image.harness.tsx, on 127.0.0.1
// only. It serves two PNG fixtures and counts the requests for each, so the harness can tell a
// cache hit from a download:
// - /photo.png (320x240) and /small.png (16x16), also under any ?query, so each test can use its own URL;
// - /count?path=/photo.png: how many times that path was served;
// - anything else: 404.
import { readFileSync } from "node:fs";
import { join } from "node:path";

const PORT = 8126;
const fixtures: Record<string, Uint8Array> = {
  "/photo.png": readFileSync(join(import.meta.dir, "fixtures/photo.png")),
  "/small.png": readFileSync(join(import.meta.dir, "fixtures/small.png")),
};
const served = new Map<string, number>();

Bun.serve({
  hostname: "127.0.0.1",
  port: PORT,
  fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/count") {
      const key = url.searchParams.get("path") ?? "";
      return new Response(String(served.get(key) ?? 0));
    }
    const body = fixtures[url.pathname];
    if (body === undefined) return new Response("not found\n", { status: 404 });
    const key = url.pathname + url.search;
    served.set(key, (served.get(key) ?? 0) + 1);
    return new Response(body, { headers: { "content-type": "image/png" } });
  },
});

console.error(`image-server: listening on 127.0.0.1:${PORT}`);
