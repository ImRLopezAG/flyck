import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { androidPackage, iosIdentity } from "../../cli/links";

/** A push the devtools Linking panel sends to the booted simulator or the connected emulator. */
export interface TestPush {
  platform: "ios" | "android";
  title: string;
  body?: string;
  /** The URL a tap opens. */
  url?: string;
  /** Custom data, as a server would put beside the notification. */
  data?: Record<string, string>;
}

/** Runs a command with arguments, never through a local shell, and resolves to its exit code and output. */
export type CommandRunner = (command: string, args: string[]) => Promise<{ code: number; output: string }>;

const MAX_TEXT = 1024;
const RECEIVER = "com.margelo.nitro.nitrorouter.NotificationTestPushReceiver";
const BUNDLE_ID = /^[A-Za-z0-9.-]+$/;
const PACKAGE = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/;

const text = (value: unknown) => typeof value === "string" && value.length <= MAX_TEXT;

/** The panel's request body as a test push, or undefined when it is not one. */
export function parseTestPush(input: unknown): TestPush | undefined {
  if (typeof input !== "object" || input === null) return undefined;
  const { platform, title, body, url, data } = input as Record<string, unknown>;
  if (platform !== "ios" && platform !== "android") return undefined;
  if (!text(title) || (title as string) === "") return undefined;
  if (body !== undefined && !text(body)) return undefined;
  if (url !== undefined && !text(url)) return undefined;
  if (data !== undefined) {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return undefined;
    const entries = Object.entries(data);
    if (entries.length > 32 || !entries.every(([key, value]) => text(key) && text(value))) return undefined;
  }
  return {
    platform,
    title: title as string,
    ...(body === undefined || body === "" ? {} : { body: body as string }),
    ...(url === undefined || url === "" ? {} : { url: url as string }),
    ...(data === undefined ? {} : { data: data as Record<string, string> }),
  };
}

/** `value` as one word for a POSIX shell, which `adb shell` hands its command to on the device. */
export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

const defaultRunner: CommandRunner = (command, args) =>
  new Promise((resolve) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.on("error", (error) => resolve({ code: -1, output: error.message }));
    child.on("close", (code) => resolve({ code: code ?? -1, output }));
  });

async function pushToSimulator(root: string, push: TestPush, run: CommandRunner) {
  const bundleId = iosIdentity(root).bundleId;
  if (bundleId === undefined || !BUNDLE_ID.test(bundleId)) {
    return { ok: false, message: "No iOS bundle id found in the Xcode project; run nitro-ui prepare." };
  }
  const payload = {
    ...push.data,
    aps: { alert: { title: push.title, ...(push.body === undefined ? {} : { body: push.body }) }, sound: "default" },
    ...(push.url === undefined ? {} : { url: push.url }),
  };
  const folder = mkdtempSync(join(tmpdir(), "nitro-router-push-"));
  const file = join(folder, "push.apns");
  try {
    writeFileSync(file, JSON.stringify(payload));
    const result = await run("xcrun", ["simctl", "push", "booted", bundleId, file]);
    return result.code === 0
      ? { ok: true, message: `Sent to the booted simulator (${bundleId}).` }
      : { ok: false, message: `simctl push failed: ${result.output.trim()}` };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

async function pushToEmulator(root: string, push: TestPush, run: CommandRunner) {
  const appId = androidPackage(root);
  if (appId === undefined || !PACKAGE.test(appId)) {
    return { ok: false, message: "No Android application id found in android/app's Gradle file." };
  }
  const extras: [string, string][] = [
    ["title", push.title],
    ...(push.body === undefined ? [] : [["body", push.body] as [string, string]]),
    ...(push.url === undefined ? [] : [["url", push.url] as [string, string]]),
    ["data", JSON.stringify(push.data ?? {})],
  ];
  const command = [
    "am broadcast",
    `-n ${appId}/${RECEIVER}`,
    ...extras.map(([key, value]) => `--es ${key} ${shellQuote(value)}`),
  ].join(" ");
  const result = await run("adb", ["shell", command]);
  return result.code === 0 && !/Exception|Error/.test(result.output)
    ? { ok: true, message: `Sent to the connected device (${appId}).` }
    : { ok: false, message: `adb broadcast failed: ${result.output.trim()}` };
}

/**
 * Sends `push` to the booted iOS simulator with `simctl push`, or to the connected Android device
 * through adb and the app's debug-only test-push receiver.
 */
export function sendTestPush(
  root: string,
  push: TestPush,
  run: CommandRunner = defaultRunner,
): Promise<{ ok: boolean; message: string }> {
  return push.platform === "ios" ? pushToSimulator(root, push, run) : pushToEmulator(root, push, run);
}
