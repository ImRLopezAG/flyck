/**
 * Captures the component previews of the UI docs on a simulator or emulator.
 *
 * Runs chat-bench's `__tests__/ui-gallery` harness, which renders each example of
 * `__tests__/ui-gallery/demos` (the same files the docs show as code) and asks this script for a
 * screenshot. This script takes it with agent-device, scales it to 440 pixels wide, writes it to
 * `public/media/<platform>/ui/<name>.png` (`<name>-dark.png` with `--appearance dark`) and records
 * it in `src/lib/ui-captures.json`, which the `ComponentPreview` component reads.
 *
 * Nitro UI has no web renderer, so these screenshots stand in for live previews.
 *
 * Run from apps/docs, with the chat-bench Debug app built for the platform:
 *
 *   bun scripts/capture-ui.ts --platform ios --device <udid> --agent-device <path> [--appearance dark] [--only button,switch]
 *
 * `--agent-device` is the agent-device command bound to that device. Set the device's appearance
 * to match `--appearance` first. On Android, forward the port with `adb reverse tcp:9877 tcp:9877`.
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    platform: { type: "string" },
    device: { type: "string" },
    "agent-device": { type: "string" },
    appearance: { type: "string", default: "light" },
    only: { type: "string", default: "" },
    "skip-build": { type: "boolean", default: true },
  },
});
const platform = values.platform;
if (platform !== "ios" && platform !== "android") throw new Error("--platform must be ios or android.");
if (values.device === undefined || values["agent-device"] === undefined)
  throw new Error("--device and --agent-device are required.");
const appearance: "light" | "dark" = values.appearance === "dark" ? "dark" : "light";
const agentDevice = values["agent-device"];

const docsRoot = resolve(import.meta.dirname, "..");
const chatBench = resolve(docsRoot, "../../packages/examples/chat-bench");
const outDir = join(docsRoot, "public/media", platform, "ui");
const manifestPath = join(docsRoot, "src/lib/ui-captures.json");
const scratch = join(docsRoot, "node_modules/.cache/capture-ui");
mkdirSync(outDir, { recursive: true });
mkdirSync(scratch, { recursive: true });

type Appearance = "light" | "dark";
type Manifest = Record<string, Partial<Record<"ios" | "android", Appearance[]>>>;

function record(name: string) {
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Manifest;
  const entry = (manifest[name] ??= {});
  const shots: Appearance[] = entry[platform as "ios" | "android"] ?? [];
  if (!shots.includes(appearance)) shots.push(appearance);
  // Light first, the preview's default.
  entry[platform as "ios" | "android"] = shots.sort((a) => (a === "light" ? -1 : 1));
  const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(manifestPath, `${JSON.stringify(sorted, null, 2)}\n`);
}

function run(command: string, args: string[]) {
  const result = spawnSync(command, args, { encoding: "utf8" });
  if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} failed:\n${result.stderr || result.stdout}`);
}

/** A step on the device: a tap or long press on visible text, a tap on a blank point near the bottom or top of the screen, or a pause. */
type Step = { press: string } | { longpress: string } | { blank: "top" | "bottom" } | { wait: number };

/** Steps that open what an example presents (a dialog, sheet, menu or toast) before its screenshot. */
const PRESENT: Record<string, Step[]> = {
  "action-sheet": [{ press: "Share note" }, { wait: 1200 }],
  alert: [{ press: "Delete note" }, { wait: 1000 }],
  "bottom-sheet": [{ press: "Show sheet" }, { wait: 1200 }],
  "context-menu": [{ longpress: "Maya Torres" }, { wait: 1500 }],
  menu: [{ press: "Sort by" }, { wait: 1000 }],
  popover: [{ press: "Status" }, { wait: 1000 }],
  snackbar: [{ press: "Archive" }, { wait: 800 }],
};
/** Steps that close it again, so it doesn't cover the next example. */
const DISMISS: Record<string, Step[]> = {
  "action-sheet": [{ blank: "bottom" }, { wait: 800 }],
  alert: [{ press: "Cancel" }, { wait: 800 }],
  "bottom-sheet": [{ blank: "top" }, { wait: 1000 }],
  "context-menu": [{ blank: "bottom" }, { wait: 1000 }],
  menu: [{ blank: "bottom" }, { wait: 800 }],
  popover: [{ blank: "bottom" }, { wait: 800 }],
  snackbar: [{ wait: 3500 }],
};
// Points clear of every example, in points on iOS and pixels on Android.
const BLANK = {
  top: platform === "ios" ? ["200", "160"] : ["540", "360"],
  bottom: platform === "ios" ? ["200", "780"] : ["540", "2100"],
};

function perform(steps: Step[] = []) {
  for (const step of steps) {
    if ("wait" in step) spawnSync("sleep", [String(step.wait / 1000)]);
    else {
      // A tap is an 80 ms long press: simulator taps can fail to reach a display's touch service, holds don't.
      const args =
        "press" in step
          ? ["longpress", step.press, "80"]
          : "longpress" in step
            ? ["longpress", step.longpress, "800"]
            : ["longpress", ...BLANK[step.blank], "80"];
      const result = spawnSync(agentDevice, args, { encoding: "utf8" });
      // The example still gets its screenshot; it just shows what was on screen.
      if (result.status !== 0)
        console.warn(
          `agent-device ${args.join(" ")} failed: ${(result.stderr || result.stdout).trim().split("\n")[0]}`,
        );
    }
  }
}

/**
 * Examples whose dark capture would mislead: plain `Text` and theme colours stay light in the harness,
 * which has no app theme, so only their light capture is kept.
 */
const LIGHT_ONLY = new Set([
  "bottom-sheet",
  "card",
  "collapsible-section",
  "disclosure-group",
  "divider",
  "label",
  "list",
  "material-theme",
  "pager",
  "popover",
  "scroll-view",
  "slider",
  "surface",
]);
/** Examples not captured: the tooltip only shows on a long press, over an icon the emulator lacks. */
const SKIP = new Set(["tooltip"]);

function capture(name: string) {
  if (SKIP.has(name) || (appearance === "dark" && LIGHT_ONLY.has(name))) return;
  perform(PRESENT[name]);
  const raw = join(scratch, `${platform}-${name}.png`);
  const file = join(outDir, `${name}${appearance === "dark" ? "-dark" : ""}.png`);
  run(agentDevice, ["screenshot", raw, ...(platform === "ios" ? ["--pixel-density", "2"] : [])]);
  // 440 pixels wide like the other captures in public/media, in a 256-colour palette to keep it small.
  run("ffmpeg", [
    "-v",
    "error",
    "-y",
    "-i",
    raw,
    "-vf",
    "scale=440:-2:flags=lanczos,split[a][b];[a]palettegen=max_colors=256[p];[b][p]paletteuse=dither=none",
    file,
  ]);
  rmSync(raw, { force: true });
  perform(DISMISS[name]);
  record(name);
  console.log(`captured ${platform}/${name}${appearance === "dark" ? " (dark)" : ""}`);
}

const server = createServer((request, response) => {
  const url = new URL(request.url ?? "/", "http://127.0.0.1");
  try {
    if (url.pathname === "/ready") return response.end("ok");
    if (url.pathname === "/only") return response.end(values.only);
    if (url.pathname === "/shot") {
      capture(url.searchParams.get("name") ?? "unnamed");
      return response.end("ok");
    }
    response.statusCode = 404;
    response.end();
  } catch (error) {
    console.error(error);
    response.statusCode = 500;
    response.end(String(error));
  }
});
server.listen(9877, "127.0.0.1");

const child = spawn(
  "bun",
  [
    "run",
    "nitro-ui",
    "test",
    "--platform",
    platform,
    "--device",
    values.device,
    ...(values["skip-build"] ? ["--skip-build"] : []),
    "--test-timeout",
    "900000",
    "ui-gallery",
  ],
  { cwd: chatBench, stdio: "inherit" },
);
child.on("exit", (code) => {
  server.close();
  process.exit(code ?? 1);
});
