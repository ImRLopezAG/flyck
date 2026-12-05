import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { parseTestPush, sendTestPush, shellQuote, type CommandRunner } from "./push";

function app() {
  const root = mkdtempSync(join(tmpdir(), "nr-push-"));
  mkdirSync(join(root, "ios/Lab.xcodeproj"), { recursive: true });
  writeFileSync(
    join(root, "ios/Lab.xcodeproj/project.pbxproj"),
    'PRODUCT_BUNDLE_IDENTIFIER = com.example.lab.widgets;\nPRODUCT_BUNDLE_IDENTIFIER = "com.example.lab";\n',
  );
  mkdirSync(join(root, "android/app"), { recursive: true });
  writeFileSync(
    join(root, "android/app/build.gradle.kts"),
    'android { defaultConfig { applicationId = "com.example.lab" } }',
  );
  return root;
}

function recorder() {
  const runs: { command: string; args: string[]; payload?: unknown }[] = [];
  const run: CommandRunner = async (command, args) => {
    const file = args.find((arg) => arg.endsWith(".apns"));
    runs.push({ command, args, ...(file === undefined ? {} : { payload: JSON.parse(readFileSync(file, "utf8")) }) });
    return { code: 0, output: "" };
  };
  return { runs, run };
}

describe("parseTestPush", () => {
  it("accepts a platform, a title, and an optional body, URL and string data", () => {
    expect(parseTestPush({ platform: "ios", title: "Hi", url: "myapp://notes/42", data: { chatId: "7" } })).toEqual({
      platform: "ios",
      title: "Hi",
      url: "myapp://notes/42",
      data: { chatId: "7" },
    });
  });

  it("rejects other platforms, a missing title, non-string data and oversized text", () => {
    expect(parseTestPush({ platform: "web", title: "Hi" })).toBeUndefined();
    expect(parseTestPush({ platform: "ios" })).toBeUndefined();
    expect(parseTestPush({ platform: "ios", title: "Hi", data: { n: 1 } })).toBeUndefined();
    expect(parseTestPush({ platform: "ios", title: "x".repeat(2000) })).toBeUndefined();
    expect(parseTestPush("ios")).toBeUndefined();
  });
});

describe("sendTestPush", () => {
  it("iOS: simctl push to the booted simulator with an APNs payload carrying url and data", async () => {
    const { runs, run } = recorder();
    const result = await sendTestPush(
      app(),
      { platform: "ios", title: "New message", body: "From Ana", url: "myapp://chats/7", data: { chatId: "7" } },
      run,
    );
    expect(result.ok).toBe(true);
    expect(runs[0]!.command).toBe("xcrun");
    expect(runs[0]!.args.slice(0, 4)).toEqual(["simctl", "push", "booted", "com.example.lab"]);
    expect(runs[0]!.payload).toEqual({
      aps: { alert: { title: "New message", body: "From Ana" }, sound: "default" },
      url: "myapp://chats/7",
      chatId: "7",
    });
  });

  it("Android: adb broadcasts to the app's test-push receiver with every value quoted for the device shell", async () => {
    const { runs, run } = recorder();
    await sendTestPush(app(), { platform: "android", title: "It's $(reboot)", url: "myapp://chats/7" }, run);
    expect(runs[0]!.command).toBe("adb");
    expect(runs[0]!.args[0]).toBe("shell");
    expect(runs[0]!.args).toHaveLength(2);
    const shell = runs[0]!.args[1]!;
    expect(shell).toContain("-n com.example.lab/com.margelo.nitro.nitrorouter.NotificationTestPushReceiver");
    expect(shell).toContain(`--es title ${shellQuote("It's $(reboot)")}`);
    expect(shell).toContain("--es url 'myapp://chats/7'");
    expect(shell).toContain(`--es data '{}'`);
  });

  it("reports a missing app id instead of running anything", async () => {
    const { runs, run } = recorder();
    const result = await sendTestPush(mkdtempSync(join(tmpdir(), "nr-push-")), { platform: "ios", title: "Hi" }, run);
    expect(result).toEqual({ ok: false, message: expect.stringContaining("bundle id") });
    expect(runs).toEqual([]);
  });

  it("reports a failing command's output", async () => {
    const result = await sendTestPush(app(), { platform: "ios", title: "Hi" }, async () => ({
      code: 1,
      output: "No devices are booted.",
    }));
    expect(result).toEqual({ ok: false, message: expect.stringContaining("No devices are booted.") });
  });
});

describe("shellQuote", () => {
  it("wraps in single quotes and escapes embedded ones", () => {
    expect(shellQuote("a b")).toBe("'a b'");
    expect(shellQuote("it's")).toBe(`'it'\\''s'`);
  });
});
