// A harness "server" (app.json `harness.servers`): `nitro-ui test` starts it after installing the
// app and before launching it. It grants the microphone to the freshly installed app on every
// booted iOS simulator and connected Android device, so the voice tests pass on a fresh install
// without a system prompt, then listens on its port until the run stops it.
//
// nitro-ui ignores a server's stdout, so the results go to stderr (which it shows) and to
// `.nitro/grant-permissions.log`. A device that has the app installed but refuses the grant fails
// the run before the app launches. nitro-ui reuses whatever already listens on the port instead of
// starting this script, so the server exits as soon as the run that started it is gone: a stale
// copy never holds the port and silently skips the grants of the next run.
//
// A simulator already holding the grant is left alone: changing an app's privacy grant kills it if
// it is running, and every booted simulator is visited, so re-granting would kill the app under
// test in another run on another simulator. Set FLYCK_GRANT_DEVICES to a comma-separated list of
// simulator UDIDs and emulator serials to visit only those.
//
// It also grants location and sets a fixed simulated position (SIMULATED_POSITION below) for the
// location tests in __tests__/lab/location.harness.tsx.
import { Database } from "bun:sqlite";
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const PORT = 8097;
const LOG = join(root, ".nitro/grant-permissions.log");

/** The app ids nitro-ui builds: the iOS target's PRODUCT_BUNDLE_IDENTIFIER and Android's applicationId. */
function appIds(): { ios: string; android: string } {
  const pbxproj = readFileSync(join(root, "ios/NitroUI.xcodeproj/project.pbxproj"), "utf8");
  const gradle = readFileSync(join(root, "android/app/build.gradle.kts"), "utf8");
  const ios = /PRODUCT_BUNDLE_IDENTIFIER = "?([\w.-]+)"?;/.exec(pbxproj)?.[1];
  const android = /applicationId\s*=\s*"([\w.]+)"/.exec(gradle)?.[1];
  if (ios === undefined || android === undefined)
    throw new Error("grant-permissions: no PRODUCT_BUNDLE_IDENTIFIER or applicationId in the native projects.");
  return { ios, android };
}

mkdirSync(join(root, ".nitro"), { recursive: true });
writeFileSync(LOG, `grant-permissions ${new Date().toISOString()}\n`);
function log(line: string) {
  console.error(`grant-permissions: ${line}`);
  appendFileSync(LOG, `${line}\n`);
}

function run(command: string, args: string[]) {
  const result = spawnSync(command, args, { encoding: "utf8" });
  return { ok: result.status === 0, out: result.stdout ?? "", err: (result.stderr ?? "").trim() };
}

/** Whether the simulator's TCC database already allows `service` for `bundle`. */
function iosGranted(udid: string, service: string, bundle: string): boolean {
  const path = join(homedir(), "Library/Developer/CoreSimulator/Devices", udid, "data/Library/TCC/TCC.db");
  if (!existsSync(path)) return false;
  try {
    const db = new Database(path, { readonly: true });
    try {
      const row = db.query("SELECT auth_value FROM access WHERE service = ? AND client = ?").get(service, bundle) as {
        auth_value: number;
      } | null;
      return row?.auth_value === 2;
    } finally {
      db.close();
    }
  } catch {
    return false;
  }
}

/** The position the location tests expect; Santo Domingo. */
const SIMULATED_POSITION = { latitude: 18.4861, longitude: -69.9312 };
const only = (process.env.FLYCK_GRANT_DEVICES ?? "")
  .split(",")
  .map((id) => id.trim())
  .filter(Boolean);
const visit = (id: string) => only.length === 0 || only.includes(id);

const ids = appIds();
const failures: string[] = [];

const simulators = run("xcrun", ["simctl", "list", "devices", "booted", "-j"]);
if (simulators.ok) {
  const { devices } = JSON.parse(simulators.out) as { devices: Record<string, { udid: string; state: string }[]> };
  for (const device of Object.values(devices).flat()) {
    if (device.state !== "Booted" || !visit(device.udid)) continue;
    if (!run("xcrun", ["simctl", "get_app_container", device.udid, ids.ios]).ok) {
      log(`iOS ${device.udid}: ${ids.ios} not installed, skipped`);
      continue;
    }
    for (const [service, name] of [
      ["kTCCServiceMicrophone", "microphone"],
      ["kTCCServiceLocation", "location"],
    ] as const) {
      if (iosGranted(device.udid, service, ids.ios)) {
        log(`iOS ${device.udid}: ${name} already granted`);
        continue;
      }
      const grant = run("xcrun", ["simctl", "privacy", device.udid, "grant", name, ids.ios]);
      log(`iOS ${device.udid}: ${name} ${grant.ok ? "granted" : `NOT granted: ${grant.err}`}`);
      if (!grant.ok) failures.push(`iOS ${device.udid}`);
    }
    const { latitude, longitude } = SIMULATED_POSITION;
    const located = run("xcrun", ["simctl", "location", device.udid, "set", `${latitude},${longitude}`]);
    log(`iOS ${device.udid}: position ${located.ok ? "set" : `NOT set: ${located.err}`}`);
  }
}

const adb = process.env.ANDROID_HOME ? `${process.env.ANDROID_HOME}/platform-tools/adb` : "adb";
const listed = run(adb, ["devices"]);
for (const line of listed.ok ? listed.out.split("\n").slice(1) : []) {
  const [serial, state] = line.trim().split(/\s+/);
  if (serial === undefined || state !== "device" || !visit(serial)) continue;
  if (!run(adb, ["-s", serial, "shell", "pm", "path", ids.android]).out.includes("package:")) {
    log(`Android ${serial}: ${ids.android} not installed, skipped`);
    continue;
  }
  // The auth tests open a Chrome Custom Tab; on a fresh emulator Chrome shows its first-run
  // screens there instead of the page, and the sign-in never returns. Chrome reads these flags
  // from this file when it is the debug app, which needs no root.
  run(adb, [
    "-s",
    serial,
    "shell",
    "echo 'chrome --disable-fre --no-default-browser-check --no-first-run' > /data/local/tmp/chrome-command-line",
  ]);
  run(adb, ["-s", serial, "shell", "am", "set-debug-app", "--persistent", "com.android.chrome"]);
  for (const permission of [
    "android.permission.RECORD_AUDIO",
    "android.permission.ACCESS_FINE_LOCATION",
    "android.permission.ACCESS_COARSE_LOCATION",
  ]) {
    const grant = run(adb, ["-s", serial, "shell", "pm", "grant", ids.android, permission]);
    log(`Android ${serial}: ${permission} ${grant.ok ? "granted" : `NOT granted: ${grant.err}`}`);
    if (!grant.ok) failures.push(`Android ${serial}`);
  }
  if (serial.startsWith("emulator-")) {
    // The emulator console takes longitude first.
    const { latitude, longitude } = SIMULATED_POSITION;
    const located = run(adb, ["-s", serial, "emu", "geo", "fix", String(longitude), String(latitude)]);
    log(`Android ${serial}: position ${located.ok ? "set" : `NOT set: ${located.err}`}`);
  }
}

if (failures.length > 0) {
  log(`failed on ${failures.join(", ")}; see ${LOG}`);
  process.exit(1);
}

try {
  Bun.serve({ hostname: "127.0.0.1", port: PORT, fetch: () => new Response("permissions granted") });
} catch (error) {
  log(`port ${PORT} is taken (${(error as Error).message}); stop what listens there and rerun.`);
  process.exit(1);
}

// Exit with the run that started this server, so no stale copy keeps the port for the next one.
const parent = process.ppid;
setInterval(() => {
  try {
    process.kill(parent, 0);
  } catch {
    process.exit(0);
  }
}, 1000);
