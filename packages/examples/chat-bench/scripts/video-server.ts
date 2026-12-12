// A harness server (app.json `harness.servers`) for __tests__/lab/video.harness.tsx, on 127.0.0.1
// only. It serves a 4-second, 320x240 H.264 clip at /clip.mp4 with byte ranges, which AVPlayer
// needs for MP4, and 404 for anything else. The same clip is also served at:
// - /slow.mp4, each response held for 800 ms, so a test can act before the video is ready;
// - /private.mp4, only to requests with `x-flyck-test: yes` (403 otherwise).
import { readFileSync } from "node:fs";
import { join } from "node:path";

const PORT = 8127;
const clip = readFileSync(join(import.meta.dir, "fixtures/clip.mp4"));

Bun.serve({
  hostname: "127.0.0.1",
  port: PORT,
  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (path !== "/clip.mp4" && path !== "/slow.mp4" && path !== "/private.mp4")
      return new Response("not found\n", { status: 404 });
    if (path === "/private.mp4" && request.headers.get("x-flyck-test") !== "yes")
      return new Response("forbidden\n", { status: 403 });
    if (path === "/slow.mp4") await new Promise<void>((resolve) => setTimeout(() => resolve(), 800));
    const headers = { "content-type": "video/mp4", "accept-ranges": "bytes" };
    const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
    if (range === null) return new Response(clip, { headers: { ...headers, "content-length": String(clip.length) } });
    const start = range[1] === "" ? Math.max(0, clip.length - Number(range[2])) : Number(range[1]);
    const end = range[1] !== "" && range[2] !== "" ? Math.min(Number(range[2]), clip.length - 1) : clip.length - 1;
    if (start > end || start >= clip.length)
      return new Response(null, { status: 416, headers: { "content-range": `bytes */${clip.length}` } });
    return new Response(clip.subarray(start, end + 1), {
      status: 206,
      headers: {
        ...headers,
        "content-range": `bytes ${start}-${end}/${clip.length}`,
        "content-length": String(end - start + 1),
      },
    });
  },
});

console.error(`video-server: listening on 127.0.0.1:${PORT}`);
