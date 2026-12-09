// A harness "server" (app.json `harness.servers`): `nitro-ui test` starts it after installing the
// app and before launching it. It grants the microphone to the freshly installed app on every
// booted iOS simulator and connected Android device, so the voice tests pass on a fresh install
// without a system prompt, then listens on its port until the run stops it.
import { spawnSync } from "node:child_process";

const BUNDLE = "dev.flyck.chatbench";
const PORT = 8097;

function run(command: string, args: string[]) {
  const result = spawnSync(command, args, { encoding: "utf8" });
  return result.status === 0 ? result.stdout : undefined;
}

const simulators = run("xcrun", ["simctl", "list", "devices", "booted", "-j"]);
if (simulators !== undefined) {
  const { devices } = JSON.parse(simulators) as { devices: Record<string, { udid: string; state: string }[]> };
  for (const device of Object.values(devices).flat()) {
    if (device.state !== "Booted") continue;
    const ok = run("xcrun", ["simctl", "privacy", device.udid, "grant", "microphone", BUNDLE]) !== undefined;
    console.log(`iOS ${device.udid}: microphone ${ok ? "granted" : "not granted (app not installed?)"}`);
  }
}

const adb = process.env.ANDROID_HOME ? `${process.env.ANDROID_HOME}/platform-tools/adb` : "adb";
const listed = run(adb, ["devices"]);
for (const line of listed?.split("\n").slice(1) ?? []) {
  const [serial, state] = line.trim().split(/\s+/);
  if (serial === undefined || state !== "device") continue;
  const ok = run(adb, ["-s", serial, "shell", "pm", "grant", BUNDLE, "android.permission.RECORD_AUDIO"]) !== undefined;
  console.log(`Android ${serial}: RECORD_AUDIO ${ok ? "granted" : "not granted (app not installed?)"}`);
}

Bun.serve({ port: PORT, fetch: () => new Response("permissions granted") });
