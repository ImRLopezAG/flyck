import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vite-plus/test";
import { parseOptions } from "../plugin/options";
import { parsePlist } from "./plist";
import { runSetup } from "./setup";
import { readPluginEntry } from "./splash";

const fixture = join(import.meta.dirname, "__fixtures__/template");
let root: string;
const read = (path: string) => readFileSync(join(root, path), "utf8");
const setup = () => runSetup(root, parseOptions(readPluginEntry(root)));
const APP_DELEGATE = "ios/App/AppDelegate.swift";
const MANIFEST = "android/app/src/main/AndroidManifest.xml";
const plist = () => parsePlist(read("ios/App/Info.plist")) as Record<string, unknown>;
const task = (name: string) => {
  mkdirSync(join(root, "src/tasks"), { recursive: true });
  writeFileSync(join(root, "src/tasks", name), "export const Task = {};\n");
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "nitro-router-tasks-"));
  cpSync(fixture, root, { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("nitro-router setup: background tasks", () => {
  test("makes the AppDelegate subclass NitroRouterAppDelegate, once", () => {
    setup();
    const source = read(APP_DELEGATE);
    expect(source).toContain("final class AppDelegate: NitroRouterAppDelegate {");
    expect(source).toContain("import NitroUIRuntime\nimport UIKit\nimport NitroRouter\n");
    expect(setup().written).toEqual([]);
  });

  test("leaves an AppDelegate with a custom base class alone and says what to do", () => {
    writeFileSync(join(root, APP_DELEGATE), "import UIKit\n\nfinal class AppDelegate: MyDelegate {}\n");
    const { notes } = setup();
    expect(read(APP_DELEGATE)).toBe("import UIKit\n\nfinal class AppDelegate: MyDelegate {}\n");
    expect(notes).toContain("AppDelegate.swift: make AppDelegate subclass NitroRouterAppDelegate.");
  });

  test("lists each task file's identifier and the background modes, idempotently", () => {
    task("sync.ts");
    setup();
    expect(plist().BGTaskSchedulerPermittedIdentifiers).toEqual(["dev.nitrorouter.task.sync"]);
    expect(plist().UIBackgroundModes).toEqual(["fetch", "processing"]);
    expect(setup().written).toEqual([]);
  });

  test("replaces only its own identifiers when tasks change, keeping the app's", () => {
    task("sync.ts");
    setup();
    writeFileSync(
      join(root, "ios/App/Info.plist"),
      read("ios/App/Info.plist").replace(
        "<string>dev.nitrorouter.task.sync</string>",
        "<string>com.example.own</string>\n\t\t<string>dev.nitrorouter.task.sync</string>",
      ),
    );
    rmSync(join(root, "src/tasks/sync.ts"));
    task("cleanup.ts");
    setup();
    expect(plist().BGTaskSchedulerPermittedIdentifiers).toEqual(["com.example.own", "dev.nitrorouter.task.cleanup"]);
  });

  test("an app without tasks gets no task keys", () => {
    setup();
    expect(plist().BGTaskSchedulerPermittedIdentifiers).toBeUndefined();
    expect(plist().UIBackgroundModes).toBeUndefined();
  });

  test("wires WorkManager's foreground service for data sync on Android, once", () => {
    setup();
    const manifest = read(MANIFEST);
    expect(manifest).toContain('xmlns:tools="http://schemas.android.com/tools"');
    expect(manifest).toContain('<uses-permission android:name="android.permission.FOREGROUND_SERVICE_DATA_SYNC" />');
    expect(manifest).toMatch(
      /<service android:name="androidx\.work\.impl\.foreground\.SystemForegroundService" android:foregroundServiceType="dataSync" tools:node="merge" \/>\n[ \t]*<!-- nitro-router background: end -->\n[ \t]*<\/application>/,
    );
    expect(setup().written).toEqual([]);
  });
});
