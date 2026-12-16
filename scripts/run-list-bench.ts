#!/usr/bin/env bun
// Drives the list benchmark (docs/research/list-benchmark.md) on one device: for each list,
// scenario and run it cold-launches that list's benchmark app on a deep link through the T3
// agent-device CLI, waits for the in-app workload to report, and adds what the host measures:
// the apps' native probe (UI-thread frames and visible blank area, read from the device log),
// Android gfxinfo, memory and CPU.
//
//   AGENT_DEVICE=<path from device_open> bun scripts/run-list-bench.ts --platform ios \
//     --device <udid|serial> [--lists flyck,flashlist,legendlist] [--scenarios cold,fling,...] [--runs 3] \
//     [--renderer Metal --refresh-hz 120 --build-mode release] (supply for iOS comparisons)
//     [--port 8095] [--max-load 8]
//
// Several devices run in parallel with one driver each, each on its own --port: the apps post to
// the port the deep link names, and iOS simulators share the host's loopback. Results append to
// $BENCH_OUT/results-<platform>-<device>.jsonl, one row per run with its device; `--summarize`
// prints median and spread tables from every results-<platform>*.jsonl there (`--by-device`
// splits them per device).
//
// The host's 1-minute load average is recorded with each run (`hostLoad`). Other work on the host
// (a native build, another device) slows emulators and simulators for every list alike, so
// `--max-load N` waits before each launch until the load is below N.
//
// Time to first rows comes two ways. `firstRowsSinceJsMs` is each app's own moment, the first
// row's layout effect, which is not the same point for every list (see the sixth round in
// docs/research/list-benchmark.md). On iOS and Android 10+, `firstRowsShownSinceJsMs` (from the bench screen's
// first render) and `firstRowsShownMs` (from the launch) take the native probe's BENCH_FIRST_ROWS
// instead: the first commit that puts a full viewport of rows on screen, the same for every list.

import { guardBuild } from "./workspace";
import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { createServer } from "node:http";
import { loadavg } from "node:os";

type Platform = "ios" | "android";
type Result = {
  list: string;
  platform: string;
  device?: string;
  scenario: string;
  run: number;
  metrics: Record<string, number>;
  environment?: (Partial<ReturnType<typeof androidEnvironment>> & { buildMode?: string | undefined }) | undefined;
};

const OUT = process.env.BENCH_OUT ?? "/tmp/flyck-bench/list-bench-v2";
/** One app per list (packages/examples/list-bench-*), each with nothing but the benchmark screen. */
const APPS: Record<string, { id: string; scheme: string }> = {
  flyck: { id: "dev.flyck.listbench.flyck", scheme: "listbenchflyck" },
  flashlist: { id: "dev.flyck.listbench.flashlist", scheme: "listbenchflash" },
  legendlist: { id: "dev.flyck.listbench.legendlist", scheme: "listbenchlegend" },
};
const benchUrl = (scheme: string, scenario: string, run: number, port: number) =>
  `${scheme}://bench?scenario=${scenario}&run=${run}&port=${port}`;

function arg(name: string, fallback?: string) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}
const sh = (command: string, args: string[]) => spawnSync(command, args, { encoding: "utf8" }).stdout ?? "";

// Read the running guest. Headless launches can override the requested AVD renderer.
export function parseAndroidEnvironment(gles: string, online: string, uptime: string, display: string, pkg: string) {
  const renderer = gles.match(/^\s*GLES:\s*(.+)$/m)?.[1]?.trim();
  const cpus = online.trim().split(",");
  const rate = display.match(/renderFrameRate[= ]+([\d.]+)/)?.[1];
  const flags = pkg.match(/pkgFlags=\[([^\]]*)\]/)?.[1];
  return {
    renderer,
    softwareRendering: renderer === undefined ? undefined : /swiftshader|lavapipe|llvmpipe/i.test(renderer),
    cores: cpus.every((range) => /^\d+(-\d+)?$/.test(range))
      ? cpus.reduce((n, range) => {
          const [first, last = first] = range.split("-").map(Number);
          return n + last! - first! + 1;
        }, 0)
      : undefined,
    uptimeSeconds: /^\d/.test(uptime) ? Math.floor(Number.parseFloat(uptime)) : undefined,
    refreshHz: rate ? Math.round(Number(rate) * 100) / 100 : undefined,
    debuggable: flags === undefined ? undefined : /\bDEBUGGABLE\b/.test(flags),
  };
}

function androidEnvironment(device: string, app: string) {
  const shell = (...args: string[]) => sh("adb", ["-s", device, "shell", ...args]);
  return parseAndroidEnvironment(
    shell("dumpsys", "SurfaceFlinger", "|", "grep", "-m1", "GLES:"),
    shell("cat", "/sys/devices/system/cpu/online"),
    shell("cat", "/proc/uptime"),
    shell("dumpsys", "display"),
    shell("dumpsys", "package", app),
  );
}

// ------------------------------------------------------------------ summary

export function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export function summarize(results: Result[], byDevice = false) {
  const groups = new Map<string, Result[]>();
  for (const result of results) {
    const list = byDevice ? `${result.list} @ ${result.device ?? "?"}` : result.list;
    const key = `${result.platform}|${result.scenario}|${list}`;
    groups.set(key, [...(groups.get(key) ?? []), result]);
  }
  const lines: string[] = [];
  for (const [key, runs] of [...groups].sort(([a], [b]) => a.localeCompare(b))) {
    const [platform, scenario, list] = key.split("|");
    const names = [...new Set(runs.flatMap((run) => Object.keys(run.metrics)))].sort((a, b) => a.localeCompare(b));
    const cells = names.map((name) => {
      const values = runs.map((run) => run.metrics[name]).filter((value): value is number => typeof value === "number");
      if (values.length === 0) return `${name}=–`;
      const round = (value: number) => Math.round(value * 10) / 10;
      return `${name}=${round(median(values))} [${round(Math.min(...values))}–${round(Math.max(...values))}]`;
    });
    lines.push(`| ${platform} | ${scenario} | ${list} | ${runs.length} | ${cells.join("<br>")} |`);
  }
  return [
    "| Platform | Scenario | List | Runs | Metrics: median [min–max] |",
    "| --- | --- | --- | --- | --- |",
    ...lines,
  ].join("\n");
}

// ------------------------------------------------------------------ host metrics

function androidPid(pkg: string, serial: string) {
  return sh("adb", ["-s", serial, "shell", "pidof", pkg]).trim();
}
function androidCpuTicks(pid: string, serial: string) {
  const stat = sh("adb", ["-s", serial, "shell", "cat", `/proc/${pid}/stat`]).split(" ");
  return Number(stat[13] ?? 0) + Number(stat[14] ?? 0);
}
function androidGfx(pkg: string, serial: string) {
  const out = sh("adb", ["-s", serial, "shell", "dumpsys", "gfxinfo", pkg]);
  const num = (pattern: RegExp) => Number(out.match(pattern)?.[1] ?? Number.NaN);
  return {
    gfxFrames: num(/Total frames rendered: (\d+)/),
    gfxJanky: num(/Janky frames: (\d+)/),
    gfxP90Ms: num(/90th percentile: (\d+)ms/),
    gfxP99Ms: num(/99th percentile: (\d+)ms/),
    gfxSlowUiThread: num(/Number Slow UI thread: (\d+)/),
  };
}
function androidPssMb(pkg: string, serial: string) {
  const out = sh("adb", ["-s", serial, "shell", "dumpsys", "meminfo", pkg]);
  const kb = Number(out.match(/TOTAL PSS:\s+(\d+)/)?.[1] ?? out.match(/TOTAL\s+(\d+)/)?.[1] ?? Number.NaN);
  return Math.round(kb / 102.4) / 10;
}
function iosPid(app: string, device: string) {
  // The simulator's launchd knows each app by bundle id: "<pid>\t<status>\tUIKitApplication:<id>[…]".
  // (Matching the executable path found another app's process: two apps can share a bundle name.)
  const line = sh("xcrun", ["simctl", "spawn", device, "launchctl", "list"])
    .split("\n")
    .find((entry) => entry.includes(`UIKitApplication:${app}[`));
  const pid = line?.trim().split(/\s+/)[0] ?? "";
  return /^\d+$/.test(pid) ? pid : "";
}
function iosCpuSeconds(pid: string) {
  const time = sh("ps", ["-o", "cputime=", "-p", pid]).trim(); // [[hh:]mm:]ss.cc
  return time.split(":").reduce((total, part) => total * 60 + Number(part), 0);
}
function iosFootprintMb(pid: string) {
  const out = sh("footprint", ["-p", pid]);
  const match = out.match(/Footprint:\s+([\d.]+)\s+(KB|MB|GB)/);
  if (!match) return Number.NaN;
  const value = Number(match[1]);
  return match[2] === "GB" ? value * 1024 : match[2] === "KB" ? value / 1024 : value;
}

// ------------------------------------------------------------------ run

async function main() {
  mkdirSync(OUT, { recursive: true });
  const platform = arg("platform", "ios") as Platform;
  if (process.argv.includes("--summarize")) {
    console.log(summarize(readResults(platform), process.argv.includes("--by-device")));
    return;
  }
  const device = arg("device")!;
  const port = Number(arg("port", "8095"));
  const file = `${OUT}/results-${platform}-${device}.jsonl`;
  const agent = process.env.AGENT_DEVICE;
  if (!agent || !device) throw new Error("Set AGENT_DEVICE (from T3 device_open) and pass --device.");
  const lists = arg("lists", "flyck,flashlist,legendlist")!.split(",");
  const scenarios = arg("scenarios", "cold,scroll,fling,slow,prepend,append")!.split(",");
  const runs = Number(arg("runs", "3"));
  const maxLoad = Number(arg("max-load", "0"));

  let onPhase: ((body: Record<string, unknown>) => Promise<void>) | undefined;
  let onResult: ((body: Result) => void) | undefined;
  const server = createServer((request, response) => {
    let text = "";
    request.on("data", (chunk: Buffer) => (text += chunk.toString()));
    request.on("end", async () => {
      let body: Record<string, unknown> = {};
      try {
        body = JSON.parse(text) as Record<string, unknown>;
      } catch {}
      if (request.url === "/phase") await onPhase?.(body);
      if (request.url === "/result") onResult?.(body as unknown as Result);
      response.end("ok");
    });
  }).listen(port);

  // Fallback channels, and the RN app's iOS frame log.
  const frameLog: {
    epochMs: number;
    frames: number;
    janky: number;
    dropped: number;
    longestMs: number;
    seconds: number;
    blankFrames: number;
    blankArea: number;
    maxBlank: number;
  }[] = [];
  /** Epoch ms of each launch's first frame with rows covering the viewport at the list's end. */
  const firstRowsShown: number[] = [];
  const logger =
    platform === "android"
      ? spawn("adb", ["-s", device, "logcat", "-v", "raw", "-T", "1"])
      : spawn("xcrun", [
          "simctl",
          "spawn",
          device,
          "log",
          "stream",
          "--style",
          "compact",
          "--predicate",
          'eventMessage CONTAINS "BENCH_"',
        ]);
  let partial = "";
  logger.stdout.setEncoding("utf8");
  logger.stdout.on("data", (chunk: string) => {
    const lines = (partial + chunk).split("\n");
    partial = lines.pop()!;
    for (const line of lines) {
      const frames = line.match(
        /BENCH_NATIVE epochMs=(\d+) frames=(\d+) janky=(\d+) dropped=(\d+) longestMs=([\d.]+) seconds=([\d.]+) blankFrames=(\d+) blankArea=(\d+) maxBlank=(\d+)/,
      );
      if (frames)
        frameLog.push({
          epochMs: +frames[1]!,
          frames: +frames[2]!,
          janky: +frames[3]!,
          dropped: +frames[4]!,
          longestMs: +frames[5]!,
          seconds: +frames[6]!,
          blankFrames: +frames[7]!,
          blankArea: +frames[8]!,
          maxBlank: +frames[9]!,
        });
      const shown = line.match(/BENCH_FIRST_ROWS epochMs=([\d.]+)/);
      if (shown) firstRowsShown.push(Number(shown[1]));
      const result = line.match(/BENCH_RESULT (\{.*\})/);
      if (result) {
        try {
          onResult?.(JSON.parse(result[1]!) as Result);
        } catch {}
      }
    }
  });
  if (platform === "android") sh("adb", ["-s", device, "reverse", `tcp:${port}`, `tcp:${port}`]);
  // Give the log stream a moment to attach before the first launch.
  await new Promise((resolve) => setTimeout(resolve, 2000));
  const clockSkew =
    platform === "android" ? Number(sh("adb", ["-s", device, "shell", "date", "+%s%3N"]).trim()) - Date.now() : 0;

  let timedOut = false;
  for (const scenario of scenarios) {
    for (let run = 1; run <= runs; run++) {
      for (const list of lists) {
        const app = APPS[list]!;
        spawnSync(agent, ["close", app.id], { stdio: "ignore" });
        await new Promise((resolve) => setTimeout(resolve, 1500));
        if (maxLoad > 0 && loadavg()[0]! >= maxLoad) {
          console.error(`waiting for host load ${loadavg()[0]!.toFixed(1)} < ${maxLoad}`);
          while (loadavg()[0]! >= maxLoad) await new Promise((resolve) => setTimeout(resolve, 5000));
        }
        const observed = platform === "android" ? androidEnvironment(device, app.id) : undefined;
        const environment = {
          ...observed,
          renderer: observed?.renderer ?? arg("renderer"),
          refreshHz: observed?.refreshHz ?? Number(arg("refresh-hz")),
          buildMode: observed?.debuggable === undefined ? arg("build-mode") : observed.debuggable ? "debug" : "release",
        };
        if (environment?.softwareRendering)
          console.error("Android is using software rendering. Compare only like configurations.");
        const hostLoad = loadavg()[0]!;
        let start: { cpu: number; at: number } | undefined;
        let pid = "";
        onPhase = async () => {
          pid = platform === "android" ? androidPid(app.id, device) : iosPid(app.id, device);
          if (platform === "android") sh("adb", ["-s", device, "shell", "dumpsys", "gfxinfo", app.id, "reset"]);
          start = { cpu: platform === "android" ? androidCpuTicks(pid, device) : iosCpuSeconds(pid), at: Date.now() };
        };
        const done = new Promise<Result | undefined>((resolve) => {
          onResult = (result) => {
            if (result.list === list && result.scenario === scenario && result.run === run) resolve(result);
          };
          setTimeout(() => resolve(undefined), 300_000);
        });
        // The app posts its phases and result to the driver; keep the port forwarded every launch.
        if (platform === "android") sh("adb", ["-s", device, "reverse", `tcp:${port}`, `tcp:${port}`]);
        const launchedAt = Date.now();
        spawnSync(agent, ["open", app.id, benchUrl(app.scheme, scenario, run, port)], { stdio: "ignore" });
        // iOS asks "Open in …?" for a custom scheme; accepting it is part of every list's launch.
        if (platform === "ios") spawnSync(agent, ["alert", "accept"], { stdio: "ignore" });
        const result = await done;
        onResult = undefined;
        if (!result) {
          timedOut = true;
          console.error(`timeout: ${platform} ${list} ${scenario} #${run}`);
          continue;
        }
        const metrics = { ...result.metrics };
        metrics.coldStartMs = metrics.firstRowsEpochMs! - clockSkew - launchedAt;
        // The native probe's first frame showing rows over the whole viewport, from the same JS
        // start as firstRowsSinceJsMs (the bench screen's first render). In React Native a row's
        // layout effect runs at its JavaScript commit, before the UI thread mounts it; in flyck it
        // runs when the native list binds the row. This one is the same moment for every list.
        const jsStart = metrics.firstRowsEpochMs! - metrics.firstRowsSinceJsMs!;
        const shownAt = firstRowsShown.find((epoch) => epoch >= launchedAt + clockSkew);
        if (shownAt !== undefined) {
          metrics.firstRowsShownSinceJsMs = Math.round(shownAt - jsStart);
          metrics.firstRowsShownMs = Math.round(shownAt - clockSkew - launchedAt);
        }
        firstRowsShown.length = 0;
        delete metrics.firstRowsEpochMs;
        pid ||= platform === "android" ? androidPid(app.id, device) : iosPid(app.id, device);
        if (start && pid) {
          const seconds = (Date.now() - start.at) / 1000;
          if (platform === "android") {
            Object.assign(metrics, androidGfx(app.id, device));
            metrics.cpuPercent = Math.round(((androidCpuTicks(pid, device) - start.cpu) / 100 / seconds) * 1000) / 10;
          } else {
            metrics.cpuPercent = Math.round(((iosCpuSeconds(pid) - start.cpu) / seconds) * 1000) / 10;
          }
          // The native probe's seconds that ended inside the scenario (it started at `start.at`
          // and ended when the result arrived, minus the settle the app does not wait for).
          const end = start.at + (metrics.scenarioMs ?? seconds * 1000);
          const windows = frameLog.filter(
            (entry) =>
              entry.epochMs - clockSkew - entry.seconds * 1000 >= start!.at - 50 &&
              entry.epochMs - clockSkew <= end + 50,
          );
          if (windows.length > 0) {
            const sum = (pick: (entry: (typeof windows)[number]) => number) =>
              windows.reduce((total, entry) => total + pick(entry), 0);
            const span = sum((entry) => entry.seconds);
            metrics.uiFrames = sum((entry) => entry.frames);
            metrics.uiJankyFrames = sum((entry) => entry.janky);
            metrics.uiDroppedFrames = sum((entry) => entry.dropped);
            metrics.uiFpsAvg = Math.round((metrics.uiFrames / span) * 10) / 10;
            metrics.uiFpsMin = Math.round(Math.min(...windows.map((entry) => entry.frames / entry.seconds)) * 10) / 10;
            metrics.uiLongestMs = Math.max(...windows.map((entry) => entry.longestMs));
            metrics.nativeBlankFrames = sum((entry) => entry.blankFrames);
            metrics.nativeBlankArea = sum((entry) => entry.blankArea);
            metrics.nativeMaxBlank = Math.max(...windows.map((entry) => entry.maxBlank));
          }
        }
        if (pid) metrics.memoryMb = platform === "android" ? androidPssMb(app.id, device) : iosFootprintMb(pid);
        metrics.hostLoad = Math.round(Math.max(hostLoad, loadavg()[0]!) * 10) / 10;
        const row: Result = { list, platform, device, scenario, run, metrics, environment };
        appendFileSync(file, `${JSON.stringify(row)}\n`);
        console.log(JSON.stringify(row));
      }
    }
  }
  logger.kill();
  server.close();
  if (platform === "android") sh("adb", ["-s", device, "reverse", "--remove", `tcp:${port}`]);
  console.log(summarize(readResults(platform)));
  if (timedOut) throw new Error("One or more list scenarios timed out.");
}

function readResults(platform: Platform) {
  if (!existsSync(OUT)) return [];
  return readdirSync(OUT)
    .filter((name) => name.startsWith(`results-${platform}`) && name.endsWith(".jsonl"))
    .flatMap((name) => readFileSync(`${OUT}/${name}`, "utf8").trim().split("\n").filter(Boolean))
    .map((line) => JSON.parse(line) as Result);
}

if (import.meta.main) {
  guardBuild();
  await main();
  // The log stream child can keep the process alive after it is killed.
  process.exit(0);
}
