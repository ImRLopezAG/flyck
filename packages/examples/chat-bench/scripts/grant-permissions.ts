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

/**
 * Whether the simulator's location daemon holds an authorization for `bundle`. Location grants live
 * there, not in TCC.db.
 */
function iosLocationGranted(udid: string, bundle: string): boolean {
  const path = join(
    homedir(),
    "Library/Developer/CoreSimulator/Devices",
    udid,
    "data/Library/Caches/locationd/clients.plist",
  );
  if (!existsSync(path)) return false;
  // The plist holds binary data, which `plutil -convert json` refuses, so read its printed form:
  // the bundle's block runs from its key to the next top-level key.
  const printed = run("plutil", ["-p", path]);
  if (!printed.ok) return false;
  const start = printed.out.indexOf(`"BundleId" => "${bundle}"`);
  if (start < 0) return false;
  const next = printed.out.indexOf('\n  "', start);
  const block = printed.out.slice(printed.out.lastIndexOf('\n  "', start), next < 0 ? undefined : next);
  return /"Authorization" => [1-9]/.test(block);
}

/**
 * Grants location on a simulator, as `location-always`, which also counts as while-in-use access.
 * The location daemon records it asynchronously, so this waits until it holds, for up to 10 s.
 */
function grantIosLocation(udid: string): boolean {
  if (iosLocationGranted(udid, ids.ios)) {
    log(`iOS ${udid}: location already granted`);
    return true;
  }
  run("xcrun", ["simctl", "privacy", udid, "grant", "location-always", ids.ios]);
  for (let waited = 0; waited < 10 && !iosLocationGranted(udid, ids.ios); waited++) Bun.sleepSync(1000);
  const held = iosLocationGranted(udid, ids.ios);
  log(`iOS ${udid}: location ${held ? "granted" : "NOT granted"}`);
  return held;
}

/** Emulators to send the simulated position to; see the interval below. */
const emulators: string[] = [];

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
    if (iosGranted(device.udid, "kTCCServiceMicrophone", ids.ios)) {
      log(`iOS ${device.udid}: microphone already granted`);
    } else {
      const grant = run("xcrun", ["simctl", "privacy", device.udid, "grant", "microphone", ids.ios]);
      log(`iOS ${device.udid}: microphone ${grant.ok ? "granted" : `NOT granted: ${grant.err}`}`);
      if (!grant.ok) failures.push(`iOS ${device.udid}`);
    }
    if (!grantIosLocation(device.udid)) failures.push(`iOS ${device.udid}`);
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
  if (serial.startsWith("emulator-")) emulators.push(serial);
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

// On Android the position comes from test location providers (`cmd location providers`), which
// replace gps, fused and network for the run: an emulator applies `emu geo fix` only while
// something already listens, so a fix sent before a test asks for one is lost. The position is
// refreshed every second, as a receiver would report it, and the providers are removed when the
// run ends.
const PROVIDERS = ["gps", "fused", "network"];
const shell = (serial: string, ...args: string[]) => run(adb, ["-s", serial, "shell", ...args]);
for (const serial of emulators) {
  shell(serial, "appops", "set", "com.android.shell", "android:mock_location", "allow");
  for (const provider of PROVIDERS) {
    shell(serial, "cmd", "location", "providers", "add-test-provider", provider);
    shell(serial, "cmd", "location", "providers", "set-test-provider-enabled", provider, "true");
  }
  log(`Android ${serial}: test location providers added`);
}
function reportPosition() {
  const { latitude, longitude } = SIMULATED_POSITION;
  for (const serial of emulators)
    for (const provider of PROVIDERS)
      Bun.spawn(
        [
          adb,
          "-s",
          serial,
          "shell",
          "cmd",
          "location",
          "providers",
          "set-test-provider-location",
          provider,
          "--location",
          `${latitude},${longitude}`,
          "--accuracy",
          "5",
        ],
        { stdout: "ignore", stderr: "ignore" },
      );
}
reportPosition();
setInterval(reportPosition, 1000);

function removeTestProviders() {
  for (const serial of emulators)
    for (const provider of PROVIDERS) shell(serial, "cmd", "location", "providers", "remove-test-provider", provider);
}

// Exit with the run that started this server, so no stale copy keeps the port for the next one.
const parent = process.ppid;
setInterval(() => {
  try {
    process.kill(parent, 0);
  } catch {
    removeTestProviders();
    process.exit(0);
  }
}, 1000);
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => {
    removeTestProviders();
    process.exit(0);
  });
