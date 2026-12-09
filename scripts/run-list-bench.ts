#!/usr/bin/env bun
// Drives the list benchmark (docs/research/list-benchmark.md) on one device: for each list,
// scenario and run it cold-launches the app on a deep link through the T3 agent-device CLI, waits
// for the in-app workload to report, and adds what only the host can measure (Android gfxinfo,
// memory, CPU; iOS footprint, CPU and the RN app's UI-thread frame log).
//
//   AGENT_DEVICE=<path from device_open> bun scripts/run-list-bench.ts --platform ios \
//     --device <udid|serial> [--lists flyck,flashlist,legendlist] [--scenarios cold,fling,...] [--runs 3]
//
// Results append to /tmp/flyck-bench/list-bench/results-<platform>.jsonl; `--summarize` prints
// median and spread tables from that file.

import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";

type Platform = "ios" | "android";
type Result = { list: string; platform: string; scenario: string; run: number; metrics: Record<string, number> };

const OUT = "/tmp/flyck-bench/list-bench";
const PORT = 8095;
const APPS: Record<string, { id: string; url: (scenario: string, run: number) => string }> = {
  flyck: { id: "dev.flyck.chatbench", url: (s, r) => `chatbench://bench?scenario=${s}&run=${r}` },
  flashlist: { id: "dev.flyck.listbenchrn", url: (s, r) => `listbenchrn://bench?list=flash&scenario=${s}&run=${r}` },
  legendlist: { id: "dev.flyck.listbenchrn", url: (s, r) => `listbenchrn://bench?list=legend&scenario=${s}&run=${r}` },
};

function arg(name: string, fallback?: string) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}
const sh = (command: string, args: string[]) => spawnSync(command, args, { encoding: "utf8" }).stdout ?? "";

// ------------------------------------------------------------------ summary

export function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export function summarize(results: Result[]) {
  const groups = new Map<string, Result[]>();
  for (const result of results) {
    const key = `${result.platform}|${result.scenario}|${result.list}`;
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
function iosPid(app: string) {
  // Simulator apps are host processes; their executable path names the app bundle.
  const name = app === "dev.flyck.chatbench" ? "/NitroUI.app/" : "/ListBenchRN.app/";
  const line = sh("ps", ["-Ao", "pid=,command="])
    .split("\n")
    .find((entry) => entry.includes(name) && entry.includes("CoreSimulator"));
  return line?.trim().split(/\s+/)[0] ?? "";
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
  const file = `${OUT}/results-${platform}.jsonl`;
  if (process.argv.includes("--summarize")) {
    const rows = existsSync(file)
      ? readFileSync(file, "utf8")
          .trim()
          .split("\n")
          .filter(Boolean)
          .map((line) => JSON.parse(line) as Result)
      : [];
    console.log(summarize(rows));
    return;
  }
  const device = arg("device")!;
  const agent = process.env.AGENT_DEVICE;
  if (!agent || !device) throw new Error("Set AGENT_DEVICE (from T3 device_open) and pass --device.");
  const lists = arg("lists", "flyck,flashlist,legendlist")!.split(",");
  const scenarios = arg("scenarios", "cold,fling,slow,prepend,append")!.split(",");
  const runs = Number(arg("runs", "3"));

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
  }).listen(PORT);

  // Fallback channels, and the RN app's iOS frame log.
  const frameLog: { epochMs: number; frames: number; janky: number; dropped: number; longestMs: number }[] = [];
  const logLines: string[] = [];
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
  logger.stdout.on("data", (chunk: Buffer) => {
    for (const line of chunk.toString().split("\n")) {
      const frames = line.match(
        /BENCH_FRAMES epochMs=(\d+) frames=(\d+) janky=(\d+) dropped=(\d+) budgetMs=[\d.]+ longestMs=([\d.]+)/,
      );
      if (frames)
        frameLog.push({
          epochMs: +frames[1]!,
          frames: +frames[2]!,
          janky: +frames[3]!,
          dropped: +frames[4]!,
          longestMs: +frames[5]!,
        });
      const result = line.match(/BENCH_RESULT (\{.*\})/);
      if (result) {
        logLines.push(result[1]!);
        try {
          onResult?.(JSON.parse(result[1]!) as Result);
        } catch {}
      }
    }
  });
  if (platform === "android") sh("adb", ["-s", device, "reverse", `tcp:${PORT}`, `tcp:${PORT}`]);
  const clockSkew =
    platform === "android" ? Number(sh("adb", ["-s", device, "shell", "date", "+%s%3N"]).trim()) - Date.now() : 0;

  for (const scenario of scenarios) {
    for (let run = 1; run <= runs; run++) {
      for (const list of lists) {
        const app = APPS[list]!;
        spawnSync(agent, ["close", app.id], { stdio: "ignore" });
        await new Promise((resolve) => setTimeout(resolve, 1500));
        let start: { cpu: number; at: number } | undefined;
        let pid = "";
        onPhase = async () => {
          pid = platform === "android" ? androidPid(app.id, device) : iosPid(app.id);
          if (platform === "android") sh("adb", ["-s", device, "shell", "dumpsys", "gfxinfo", app.id, "reset"]);
          start = { cpu: platform === "android" ? androidCpuTicks(pid, device) : iosCpuSeconds(pid), at: Date.now() };
        };
        const done = new Promise<Result | undefined>((resolve) => {
          onResult = resolve;
          setTimeout(() => resolve(undefined), 240_000);
        });
        const launchedAt = Date.now();
        spawnSync(agent, ["open", app.id, app.url(scenario, run)], { stdio: "ignore" });
        // iOS asks "Open in …?" for a custom scheme; accepting it is part of every list's launch.
        if (platform === "ios") spawnSync(agent, ["alert", "accept"], { stdio: "ignore" });
        const result = await done;
        onResult = undefined;
        if (!result) {
          console.error(`timeout: ${platform} ${list} ${scenario} #${run}`);
          continue;
        }
        const metrics = { ...result.metrics };
        metrics.coldStartMs = metrics.firstRowsEpochMs! - clockSkew - launchedAt;
        delete metrics.firstRowsEpochMs;
        pid ||= platform === "android" ? androidPid(app.id, device) : iosPid(app.id);
        if (start && pid) {
          const seconds = (Date.now() - start.at) / 1000;
          if (platform === "android") {
            Object.assign(metrics, androidGfx(app.id, device));
            metrics.cpuPercent = Math.round(((androidCpuTicks(pid, device) - start.cpu) / 100 / seconds) * 1000) / 10;
          } else {
            metrics.cpuPercent = Math.round(((iosCpuSeconds(pid) - start.cpu) / seconds) * 1000) / 10;
            const windows = frameLog.filter((entry) => entry.epochMs >= start!.at && entry.epochMs <= Date.now());
            if (list !== "flyck" && windows.length > 0) {
              metrics.uiJankyFrames = windows.reduce((sum, entry) => sum + entry.janky, 0);
              metrics.uiDroppedFrames = windows.reduce((sum, entry) => sum + entry.dropped, 0);
              metrics.uiFrames = windows.reduce((sum, entry) => sum + entry.frames, 0);
            }
          }
        }
        if (pid) metrics.memoryMb = platform === "android" ? androidPssMb(app.id, device) : iosFootprintMb(pid);
        const row: Result = { list, platform, scenario, run, metrics };
        appendFileSync(file, `${JSON.stringify(row)}\n`);
        console.log(JSON.stringify(row));
      }
    }
  }
  logger.kill();
  server.close();
  if (platform === "android") sh("adb", ["-s", device, "reverse", "--remove", `tcp:${PORT}`]);
  const rows = readFileSync(file, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as Result);
  console.log(summarize(rows));
}

if (import.meta.main) await main();
