// A harness server (app.json `harness.servers`) for __tests__/lab/camera.harness.tsx. `nitro-ui
// test` starts it after installing the app and before launching it. It copies the barcode images
// and files in fixtures/ (qr.png, qr-corner.png, ean13.png, notes.txt) into the app's cache
// directory on each target device, where scanImage can read them, and answers where they went:
// - GET /path?platform=ios|android&name=qr.png: the file's path on the device.
//
// On Android it also takes camera access away before launch, so the harness starts where a user
// does, and gives it back on request:
// - POST /grant: grants the camera, then sends the app to the background and back, as returning
//   from the permission prompt or Settings does.
//
// Target devices are those named in FLYCK_GRANT_DEVICES (comma-separated simulator UDIDs and adb
// serials), or every booted simulator and connected Android device when it is unset. On iOS the
// path is in the first target simulator that has the app.
//
// Logs go to stderr and `.nitro/camera-fixtures.log`. Like grant-permissions.ts, it exits with the
// run that started it, so a stale copy never holds the port.
import { spawnSync } from "node:child_process";
import { appendFileSync, copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const PORT = 8128;
const LOG = join(root, ".nitro/camera-fixtures.log");
const FOLDER = "flyck-camera-fixtures";
const fixtures = readdirSync(join(import.meta.dir, "fixtures")).filter((name) =>
  /^(qr|qr-corner|ean13)\.png$|^notes\.txt$/.test(name),
);
const only = process.env.FLYCK_GRANT_DEVICES?.split(",")
  .map((id) => id.trim())
  .filter(Boolean);
const targeted = (id: string) => only === undefined || only.includes(id);

mkdirSync(join(root, ".nitro"), { recursive: true });
writeFileSync(LOG, `camera-fixtures ${new Date().toISOString()}\n`);
function log(line: string) {
  console.error(`camera-fixtures: ${line}`);
  appendFileSync(LOG, `${line}\n`);
}

function run(command: string, args: string[]) {
  const result = spawnSync(command, args, { encoding: "utf8" });
  return { ok: result.status === 0, out: (result.stdout ?? "").trim(), err: (result.stderr ?? "").trim() };
}

function appIds(): { ios: string; android: string } {
  const pbxproj = readFileSync(join(root, "ios/NitroUI.xcodeproj/project.pbxproj"), "utf8");
  const gradle = readFileSync(join(root, "android/app/build.gradle.kts"), "utf8");
  const ios = /PRODUCT_BUNDLE_IDENTIFIER = "?([\w.-]+)"?;/.exec(pbxproj)?.[1];
  const android = /applicationId\s*=\s*"([\w.]+)"/.exec(gradle)?.[1];
  if (ios === undefined || android === undefined)
    throw new Error("camera-fixtures: no PRODUCT_BUNDLE_IDENTIFIER or applicationId in the native projects.");
  return { ios, android };
}

const ids = appIds();
let iosFolder: string | undefined;
const androidFolder = `/data/user/0/${ids.android}/cache/${FOLDER}`;
const androidDevices: string[] = [];
const CAMERA = "android.permission.CAMERA";

const simulators = run("xcrun", ["simctl", "list", "devices", "booted", "-j"]);
if (simulators.ok) {
  const { devices } = JSON.parse(simulators.out) as { devices: Record<string, { udid: string; state: string }[]> };
  for (const device of Object.values(devices).flat()) {
    if (device.state !== "Booted" || !targeted(device.udid)) continue;
    const container = run("xcrun", ["simctl", "get_app_container", device.udid, ids.ios, "data"]);
    if (!container.ok) continue;
    // The simulator's file system is the Mac's, so the files are copied straight in.
    const folder = join(container.out, "Library/Caches", FOLDER);
    mkdirSync(folder, { recursive: true });
    for (const name of fixtures) copyFileSync(join(import.meta.dir, "fixtures", name), join(folder, name));
    iosFolder ??= folder;
    log(`iOS ${device.udid}: copied ${fixtures.join(", ")} to ${folder}`);
  }
}

const adb = process.env.ANDROID_HOME ? `${process.env.ANDROID_HOME}/platform-tools/adb` : "adb";
const listed = run(adb, ["devices"]);
for (const line of listed.ok ? listed.out.split("\n").slice(1) : []) {
  const [serial, state] = line.trim().split(/\s+/);
  if (serial === undefined || state !== "device" || !targeted(serial)) continue;
  if (!run(adb, ["-s", serial, "shell", "pm", "path", ids.android]).out.includes("package:")) continue;
  androidDevices.push(serial);
  // Revoking stops the app, which hasn't launched yet.
  const revoked = run(adb, ["-s", serial, "shell", "pm", "revoke", ids.android, CAMERA]);
  log(`Android ${serial}: camera ${revoked.ok ? "revoked" : `NOT revoked: ${revoked.err}`}`);
  // The app's own folder is private; run-as copies into it as the (debuggable) app.
  run(adb, ["-s", serial, "shell", "run-as", ids.android, "mkdir", "-p", `cache/${FOLDER}`]);
  for (const name of fixtures) {
    const staged = `/data/local/tmp/${FOLDER}-${name}`;
    const pushed = run(adb, ["-s", serial, "push", join(import.meta.dir, "fixtures", name), staged]);
    const copied = run(adb, ["-s", serial, "shell", "run-as", ids.android, "cp", staged, `cache/${FOLDER}/${name}`]);
    log(`Android ${serial}: ${name} ${pushed.ok && copied.ok ? "copied" : `NOT copied: ${pushed.err || copied.err}`}`);
  }
}

try {
  Bun.serve({
    hostname: "127.0.0.1",
    port: PORT,
    async fetch(request) {
      const url = new URL(request.url);
      if (url.pathname === "/grant" && request.method === "POST") {
        for (const serial of androidDevices) {
          const granted = run(adb, ["-s", serial, "shell", "pm", "grant", ids.android, CAMERA]);
          log(`Android ${serial}: camera ${granted.ok ? "granted" : `NOT granted: ${granted.err}`}`);
          run(adb, ["-s", serial, "shell", "input", "keyevent", "KEYCODE_HOME"]);
          await new Promise<void>((resolve) => setTimeout(() => resolve(), 1500));
          run(adb, ["-s", serial, "shell", "monkey", "-p", ids.android, "-c", "android.intent.category.LAUNCHER", "1"]);
        }
        return new Response("granted\n");
      }
      const name = url.searchParams.get("name") ?? "";
      if (url.pathname !== "/path" || !fixtures.includes(name)) return new Response("not found\n", { status: 404 });
      const folder = url.searchParams.get("platform") === "ios" ? iosFolder : androidFolder;
      if (folder === undefined) return new Response("no simulator has the app\n", { status: 404 });
      return new Response(`${folder}/${name}`);
    },
  });
} catch (error) {
  log(`port ${PORT} is taken (${(error as Error).message}); stop what listens there and rerun.`);
  process.exit(1);
}

const parent = process.ppid;
setInterval(() => {
  try {
    process.kill(parent, 0);
  } catch {
    process.exit(0);
  }
}, 1000);
