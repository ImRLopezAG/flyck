import { guardBuild } from "./workspace";
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { once } from "node:events";
import { resolve } from "node:path";
import { PNG } from "pngjs";

type Platform = "ios" | "android";

// Reviewed portrait dimensions for the nested flex columns in native-visual.harness.tsx.
// Never infer the baseline from the captured image.
export const profiles = {
  ios: { "iphone-17-pro": [1206, 2622], "iphone-17-pro-max": [1320, 2868] },
  android: { pixel_6: [1080, 2400], pixel_4: [1080, 2280] },
} as const;
const defaults = { ios: "iphone-17-pro", android: "pixel_6" };

function baseline(platform: Platform, profile: string) {
  const sizes: Record<string, readonly [number, number]> = profiles[platform];
  const size = Object.hasOwn(sizes, profile) && sizes[profile];
  if (!size) throw new Error(`Missing visual baseline for ${platform}/${profile}`);
  const [width, height] = size;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 400 || height < 1000 || width >= height)
    throw new Error(`Invalid visual baseline for ${platform}/${profile}`);
  return { width, height };
}

export function assertVisual(platform: Platform, bytes: Buffer, profile = defaults[platform], out?: string) {
  const ref = baseline(platform, profile);
  if (!bytes.length) throw new Error("Missing native screenshot");
  const { width, height, data } = PNG.sync.read(bytes);
  const label = `${platform}/${profile}`;
  if (width !== ref.width || height !== ref.height)
    throw new Error(`${label}: expected ${ref.width}x${ref.height}, got ${width}x${height}`);

  const left = Math.round(width / 4);
  const right = Math.round((width * 3) / 4);
  const middle = height / 2;
  const expected = out ? new PNG({ width, height }) : undefined;
  let diff: PNG | undefined;
  let first = "";
  let count = 0;
  // Leave room for OS bars, vertical safe-area offsets and fractional column rounding.
  for (let y = 300; y < height - 300; y++) {
    for (let x = 40; x < width - 40; x++) {
      if (Math.abs(x - left) <= 3 || Math.abs(x - right) <= 3) continue;
      if (x > left && x < right && Math.abs(y - middle) <= 100) continue;
      const color = x < left ? 0xff0000ff : x > right ? 0x0000ffff : y < middle ? 0xffffffff : 0x000000ff;
      const offset = (y * width + x) * 4;
      expected?.data.writeUInt32BE(color, offset);
      const actual = data.readUInt32BE(offset);
      if (actual === color) continue;
      count++;
      if (count === 1) first = `(${x},${y}) expected RGBA ${color.toString(16)}, got ${actual.toString(16)}`;
      if (out) {
        diff ??= new PNG({ width, height });
        diff.data.writeUInt32BE(0xff00ffff, offset);
      }
    }
  }
  if (out && diff && expected) {
    writeFileSync(resolve(out, "expected.png"), PNG.sync.write(expected));
    writeFileSync(resolve(out, "diff.png"), PNG.sync.write(diff));
  }
  if (count) throw new Error(`${label}: ${count} mismatched pixels, first ${first}`);
}

async function run(platform: Platform, device: string, profile = defaults[platform]) {
  baseline(platform, profile);
  const out = resolve(import.meta.dirname, "../native-visual", platform, profile, "flex-columns");
  mkdirSync(out, { recursive: true });
  const file = resolve(out, "actual.png");
  const failure = resolve(out, "failure.txt");
  for (const name of ["actual.png", "expected.png", "diff.png", "failure.txt"])
    rmSync(resolve(out, name), { force: true });
  let captured = false;
  const server = createServer((request, response) => {
    if (request.url === "/ready") return response.end("visual");
    if (request.url !== "/shot" || captured) return response.writeHead(404).end();
    try {
      const options = { maxBuffer: 16 * 1024 * 1024, timeout: 15000 };
      if (platform === "ios") {
        execFileSync("xcrun", ["simctl", "io", device, "screenshot", "--type=png", file], options);
      } else {
        writeFileSync(file, execFileSync("adb", ["-s", device, "exec-out", "screencap", "-p"], options));
      }
      assertVisual(platform, readFileSync(file), profile, out);
      captured = true;
      response.end("ok");
    } catch (error) {
      console.error(error);
      writeFileSync(failure, String(error) + "\n");
      response.writeHead(500).end();
    }
  });
  server.listen(9878, "127.0.0.1");
  await once(server, "listening");
  try {
    const child = spawn(
      "bun",
      ["run", `test:${platform}`, "--device", device, "--test-timeout", "30000", "native-visual.harness"],
      {
        cwd: resolve(import.meta.dirname, "../packages/examples/chat-bench"),
        stdio: "inherit",
        env: { ...process.env, FLYCK_GRANT_DEVICES: "none" },
      },
    );
    const [code] = await once(child, "exit");
    if (code !== 0 || !captured)
      throw new Error(`Native visual harness exited ${code}, screenshot verified: ${captured}`);
  } catch (error) {
    writeFileSync(failure, String(error) + "\n", { flag: "a" });
    throw error;
  } finally {
    server.close();
  }
}

if (import.meta.main) {
  guardBuild();
  const [, , platform, device, profile] = process.argv;
  if ((platform !== "ios" && platform !== "android") || !device) throw new Error("Expected ios|android and device ID");
  await run(platform, device, profile);
}
