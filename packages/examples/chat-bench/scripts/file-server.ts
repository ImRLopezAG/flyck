// A harness server (app.json `harness.servers`) for __tests__/lab/file-system.harness.tsx, on
// 127.0.0.1 only. It serves the files the download tests fetch:
// - /file.bin: 2 MiB with a Content-Length, each byte its offset modulo 251.
// - /nolength.bin: 256 KiB streamed in chunks with no Content-Length.
// - /slow.bin: 2 MiB sent in 64 KiB chunks 100 ms apart, long enough to cancel.
// - /headers: the request's x-flyck-test header as the body.
// - anything else: 404.
const PORT = 8125;
const MIB = 1024 * 1024;

const pattern = (size: number) => {
  const bytes = new Uint8Array(size);
  for (let i = 0; i < size; i++) bytes[i] = i % 251;
  return bytes;
};
const file = pattern(2 * MIB);

function chunked(bytes: Uint8Array, chunk: number, delayMs: number): ReadableStream<Uint8Array> {
  let offset = 0;
  return new ReadableStream({
    async pull(controller) {
      if (offset >= bytes.length) return controller.close();
      if (delayMs > 0) await Bun.sleep(delayMs);
      controller.enqueue(bytes.subarray(offset, offset + chunk));
      offset += chunk;
    },
  });
}

Bun.serve({
  hostname: "127.0.0.1",
  port: PORT,
  fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === "/file.bin")
      return new Response(file, { headers: { "content-type": "application/octet-stream" } });
    if (pathname === "/nolength.bin")
      return new Response(chunked(file.subarray(0, 256 * 1024), 32 * 1024, 0), {
        headers: { "content-type": "application/octet-stream" },
      });
    if (pathname === "/slow.bin")
      return new Response(chunked(file, 64 * 1024, 100), {
        headers: { "content-type": "application/octet-stream", "content-length": String(file.length) },
      });
    if (pathname === "/headers") return new Response(request.headers.get("x-flyck-test") ?? "");
    return new Response("not found\n", { status: 404 });
  },
});

console.error(`file-server: listening on 127.0.0.1:${PORT}`);

// A module, so its top-level names stay out of the other harness servers' scope.
export {};
