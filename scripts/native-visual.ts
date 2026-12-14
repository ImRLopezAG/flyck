import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { once } from "node:events";
import { resolve } from "node:path";
import { PNG } from "pngjs";

const references = {
  ios: { width: 1206, height: 2622, left: 302, right: 904, middle: 1311 },
  android: { width: 1080, height: 2400, left: 270, right: 810, middle: 1200 },
};
type Platform = keyof typeof references;

export function assertVisual(platform: Platform, bytes: Buffer) {
  if (!bytes.length) throw new Error("Missing native screenshot");
  const { width, height, data } = PNG.sync.read(bytes);
  const ref = references[platform];
  if (width !== ref.width || height !== ref.height)
    throw new Error(`${platform}: expected ${ref.width}x${ref.height}, got ${width}x${height}`);

  // Leave room for OS bars, vertical safe-area offsets and fractional column rounding.
  for (let y = 300; y < height - 300; y++) {
    for (let x = 40; x < width - 40; x++) {
      if (Math.abs(x - ref.left) <= 3 || Math.abs(x - ref.right) <= 3) continue;
      const center = x > ref.left && x < ref.right;
      if (center && Math.abs(y - ref.middle) <= 100) continue;
      const expected =
        x < ref.left ? 0xff0000ff : x > ref.right ? 0x0000ffff : y < ref.middle ? 0xffffffff : 0x000000ff;
      const actual = data.readUInt32BE((y * width + x) * 4);
      if (actual !== expected)
        throw new Error(`${platform} (${x},${y}) expected RGBA ${expected.toString(16)}, got ${actual.toString(16)}`);
    }
  }
}

export function captureScreen(platform: Platform, device: string, file: string) {
  const options = { maxBuffer: 16 * 1024 * 1024, timeout: 15000 };
  if (platform === "ios") {
    execFileSync("xcrun", ["simctl", "io", device, "screenshot", "--type=png", file], options);
  } else {
    writeFileSync(file, execFileSync("adb", ["-s", device, "exec-out", "screencap", "-p"], options));
  }
}

export async function runHarness(platform: Platform, device: string, filter: string) {
  const child = spawn("bun", ["run", `test:${platform}`, "--device", device, "--test-timeout", "30000", filter], {
    cwd: resolve(import.meta.dirname, "../packages/examples/chat-bench"),
    stdio: "inherit",
    env: { ...process.env, FLYCK_GRANT_DEVICES: "none" },
  });
  const [code] = await once(child, "exit");
  return code;
}

async function run(platform: Platform, device: string) {
  const out = resolve(import.meta.dirname, "../native-visual", platform);
  mkdirSync(out, { recursive: true });
  const file = resolve(out, "actual.png");
  const failure = resolve(out, "failure.txt");
  rmSync(file, { force: true });
  rmSync(failure, { force: true });
  let captured = false;
  const server = createServer((request, response) => {
    if (request.url === "/ready") return response.end("visual");
    if (request.url !== "/shot" || captured) return response.writeHead(404).end();
    try {
      captureScreen(platform, device, file);
      assertVisual(platform, readFileSync(file));
      captured = true;
      response.end("ok");
    } catch (error) {
      console.error(error);
      writeFileSync(failure, String(error));
      response.writeHead(500).end();
    }
  });
  server.listen(9878, "127.0.0.1");
  await once(server, "listening");
  try {
    const code = await runHarness(platform, device, "native-visual.harness");
    if (code !== 0 || !captured)
      throw new Error(`Native visual harness exited ${code}, screenshot verified: ${captured}`);
  } finally {
    server.close();
  }
}

if (import.meta.main) {
  const [, , platform, device] = process.argv;
  if ((platform !== "ios" && platform !== "android") || !device) throw new Error("Expected ios|android and device ID");
  await run(platform, device);
}
