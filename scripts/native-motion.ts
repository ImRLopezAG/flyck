import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { PNG } from "pngjs";
import { captureScreen, runHarness } from "./native-visual";
import { compareMedians } from "./perf";

type Platform = "ios" | "android";
type Mode = "standard" | "reduced";
type Window = {
  kind: string;
  source: string;
  intervals: number;
  lateIntervals: number;
  expectedIntervalMs: number;
  meanIntervalMs: number;
  maxIntervalMs: number;
};

export function summarize(runs: Window[][]) {
  if (!Array.isArray(runs) || runs.length !== 3) throw Error("Expected three streaming runs");
  const hz = new Set<number>();
  const samples = runs.map((run) => {
    if (!Array.isArray(run) || run.length < 3) throw Error("Insufficient display windows");
    let intervals = 0,
      late = 0,
      duration = 0,
      worst = 0;
    for (const frame of run) {
      const {
        intervals: n,
        lateIntervals: l,
        expectedIntervalMs: expected,
        meanIntervalMs: mean,
        maxIntervalMs: max,
      } = frame;
      if (
        frame.kind !== "frames" ||
        frame.source !== "native" ||
        !Number.isSafeInteger(n) ||
        n <= 0 ||
        !Number.isSafeInteger(l) ||
        l < 0 ||
        l > n ||
        ![expected, mean, max].every((v) => Number.isFinite(v) && v > 0) ||
        max < mean
      )
        throw Error("Invalid native display window");
      hz.add(Math.round(1000 / expected));
      intervals += n;
      late += l;
      duration += mean * n;
      worst = Math.max(worst, max);
    }
    return { meanMs: duration / intervals, lateRatio: late / intervals, worstMs: worst };
  });
  if (hz.size !== 1) throw Error("Refresh rate changed");
  return { hz: [...hz][0], samples };
}

// Compare settled app pixels only. Keep platform-specific baselines for fonts and native controls.
export function differences(a: PNG, b: PNG) {
  if (a.width !== b.width || a.height !== b.height) throw Error("Screenshot dimensions changed");
  let changed = 0,
    x = 0,
    y = 0;
  const start = Math.floor(a.height * 0.08) * a.width,
    end = Math.floor(a.height * 0.9) * a.width;
  for (let i = start; i < end; i++)
    if (a.data.readUInt32BE(i * 4) !== b.data.readUInt32BE(i * 4)) {
      changed++;
      x += i % a.width;
      y += Math.floor(i / a.width);
    }
  return { changed, x: x / (changed || 1) / a.width, y: y / (changed || 1) / a.height };
}

function read(dir: string, platform: Platform, mode: Mode) {
  const path = resolve(dir, platform, mode);
  const report = JSON.parse(readFileSync(resolve(path, "report.json"), "utf8"));
  if (report.platform !== platform || report.mode !== mode || !report.device) throw Error("Wrong capture metadata");
  const off = PNG.sync.read(readFileSync(resolve(path, "off.png")));
  const on = PNG.sync.read(readFileSync(resolve(path, "on.png")));
  const delta = differences(off, on);
  if (delta.changed < 50 || delta.x > 0.3 || delta.y > 0.3) throw Error("Missing visible switch change");
  return { off, on, delta, device: report.device, ...summarize(report.runs) };
}

export function compareMotion(base: string, next: string) {
  if (resolve(base) === resolve(next)) throw Error("Use distinct reports");
  const results = [];
  for (const mode of ["standard", "reduced"] as const) {
    let ios: ReturnType<typeof differences> | undefined;
    for (const platform of ["ios", "android"] as const) {
      const a = read(base, platform, mode),
        b = read(next, platform, mode);
      if (a.device !== b.device || a.hz !== b.hz) throw Error("Device or refresh rate changed");
      if (platform === "ios") ios = b.delta;
      else if (ios && (Math.abs(ios.x - b.delta.x) > 0.05 || Math.abs(ios.y - b.delta.y) > 0.05))
        throw Error(`${mode}: switch location differs across platforms`);
      for (const state of ["off", "on"] as const) {
        const { changed: pixels } = differences(a[state], b[state]);
        if (pixels) throw Error(`${platform} ${mode} ${state}: ${pixels} changed pixels`);
      }
      for (const metric of ["meanMs", "lateRatio", "worstMs"] as const) {
        results.push({
          platform,
          mode,
          metric,
          ...compareMedians(
            a.samples.map((r) => r[metric]),
            b.samples.map((r) => r[metric]),
            false,
          ),
        });
      }
    }
  }
  return results;
}

async function capture(platform: Platform, device: string, mode: Mode, dir: string) {
  const root = resolve(import.meta.dirname, "..");
  if (execFileSync("git", ["branch", "--show-current"], { cwd: root, encoding: "utf8" }).trim() !== "main")
    throw Error("Native capture runs on main only");
  const app = resolve(root, "packages/examples/chat-bench");
  const out = resolve(dir, platform, mode);
  mkdirSync(resolve(dir, platform), { recursive: true });
  mkdirSync(out);
  let runs: Window[][] | undefined;
  const server = createServer(async (req, res) => {
    try {
      if (req.url === "/mode") return res.end(mode);
      if (req.url === "/off" || req.url === "/on") {
        captureScreen(platform, device, resolve(out, req.url.slice(1) + ".png"));
        console.log(
          req.url === "/off"
            ? "Activate Stream replies once within 30 seconds"
            : "Press Start stream within 30 seconds",
        );
      } else if (req.method === "POST" && req.url === "/runs") {
        let body = "";
        for await (const part of req) body += part;
        const data = JSON.parse(body);
        summarize(data);
        runs = data;
      } else return res.writeHead(404).end();
      res.end("ok");
    } catch (error) {
      console.error(error);
      res.writeHead(500).end();
    }
  });
  const stage = mkdtempSync(resolve(app, "__tests__/motion-"));
  try {
    server.listen(9878, "127.0.0.1");
    await once(server, "listening");
    for (const file of ["switch.tsx", "button.tsx", "theme.tsx", "palette.ts"])
      copyFileSync(resolve(root, "registry/native", file), resolve(stage, file));
    copyFileSync(resolve(root, "registry/stylex/layout.tsx"), resolve(stage, "layout.tsx"));
    copyFileSync(resolve(app, "validation/native/motion.tsx"), resolve(stage, "motion.harness.tsx"));
    if ((await runHarness(platform, device, "motion.harness")) !== 0 || !runs) throw Error("Incomplete native run");
    writeFileSync(resolve(out, "report.json"), JSON.stringify({ device, platform, mode, runs }));
    read(dir, platform, mode);
  } finally {
    server.close();
    rmSync(stage, { recursive: true, force: true });
  }
}

if (import.meta.main) {
  const [command, a, b, mode, out] = process.argv.slice(2);
  if (command === "compare" && a && b) {
    const results = compareMotion(a, b);
    console.table(results);
    if (results.some((r) => r.regression)) process.exitCode = 1;
  } else if (
    command === "capture" &&
    (a === "ios" || a === "android") &&
    b &&
    (mode === "standard" || mode === "reduced") &&
    out
  ) {
    await capture(a, b, mode, out);
  } else throw Error("Expected capture ios|android DEVICE standard|reduced DIR or compare BASE NEXT");
}
