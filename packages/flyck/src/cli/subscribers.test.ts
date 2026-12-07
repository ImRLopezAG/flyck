import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vite-plus/test";
import { applySplash } from "../cli-kit/apply";
import {
  kotlinSubscribers,
  parseModuleDeclaration,
  planSubscribers,
  readModuleDeclarations,
  swiftSubscribers,
} from "./subscribers";

const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function app(dependencies: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), "flyck-subscribers-"));
  roots.push(root);
  cpSync(join(import.meta.dirname, "__fixtures__/template"), root, { recursive: true });
  writeFileSync(join(root, "package.json"), JSON.stringify({ name: "app", dependencies }));
  return root;
}

function installed(root: string, name: string, declaration?: unknown) {
  const folder = join(root, "node_modules", name);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "package.json"), JSON.stringify({ name }));
  if (declaration !== undefined) writeFileSync(join(folder, "flyck-module.json"), JSON.stringify(declaration));
}

it("lists exactly the declared subscribers, early ones first", () => {
  const root = app({ flyck: "*", "@flyck/maps": "*", "@flyck/telemetry": "*", lodash: "*" });
  installed(root, "flyck", {
    ios: {
      module: "Flyck",
      appDelegateSubscribers: ["CoreSubscriber"],
      sceneSubscribers: ["CoreScene"],
    },
    android: { activityListeners: ["com.margelo.nitro.flyck.CoreListener"] },
  });
  installed(root, "@flyck/telemetry", {
    ios: {
      module: "FlyckTelemetry",
      appDelegateSubscribers: [{ class: "CrashSubscriber", priority: "early" }],
    },
    android: { activityListeners: ["dev.flyck.telemetry.CrashListener"] },
  });
  installed(root, "@flyck/maps", { ios: { module: "FlyckMaps", sceneSubscribers: ["MapsScene"] } });
  installed(root, "lodash");

  const declarations = readModuleDeclarations(root);
  expect(declarations.map((entry) => entry.packageName)).toEqual(["flyck", "@flyck/maps", "@flyck/telemetry"]);
  const swift = swiftSubscribers(declarations);
  expect(swift).toContain("import Flyck\nimport FlyckMaps\nimport FlyckTelemetry\n");
  expect(swift.indexOf("CrashSubscriber()")).toBeLessThan(swift.indexOf("CoreSubscriber()"));
  expect(swift).toContain("    CoreScene(),\n    MapsScene(),\n");
  expect(swift.match(/\(\),/g)).toHaveLength(4);
  const kotlin = kotlinSubscribers(declarations);
  expect(kotlin).toContain("    com.margelo.nitro.flyck.CoreListener(),\n    dev.flyck.telemetry.CrashListener(),\n");
});

it("gives an app with no feature packages empty lists that still compile", () => {
  const root = app({ react: "*" });
  installed(root, "react");
  const declarations = readModuleDeclarations(root);
  expect(declarations).toEqual([]);
  const swift = swiftSubscribers(declarations);
  expect(swift).toContain("import Flyck\n");
  expect(swift).toContain("static let appDelegateSubscribers: [any FlyckAppDelegateSubscriber] = []");
  expect(swift).toContain("static let sceneSubscribers: [any FlyckSceneSubscriber] = []");
  expect(kotlinSubscribers(declarations)).toContain(
    "override val activityListeners: List<FlyckActivityListener> = listOf()",
  );
});

it("writes both files into the app and changes nothing on a second run", () => {
  const root = app({ flyck: "*" });
  installed(root, "flyck", { ios: { module: "Flyck", appDelegateSubscribers: ["A"] } });
  const first = applySplash(root, planSubscribers(root).outputs);
  expect(first.map((path) => path.slice(root.length))).toEqual([
    "/ios/App/FlyckSubscribers.swift",
    "/android/app/src/main/java/dev/flyck/generated/FlyckSubscribers.kt",
  ]);
  expect(readFileSync(first[0]!, "utf8")).toContain("@objc(FlyckSubscribers)");
  expect(applySplash(root, planSubscribers(root).outputs)).toEqual([]);
});

it("rejects a malformed declaration with the package it came from", () => {
  expect(() => parseModuleDeclaration({ ios: { appDelegateSubscribers: ["A"] } }, "@flyck/x")).toThrow(
    "@flyck/x/flyck-module.json: ios.module",
  );
  expect(() =>
    parseModuleDeclaration({ ios: { module: "X", appDelegateSubscribers: [{ class: "A", priority: "late" }] } }, "p"),
  ).toThrow("priority");
  expect(() => parseModuleDeclaration({ android: { activityListeners: ["Bare"] } }, "p")).toThrow("fully qualified");
  expect(() => parseModuleDeclaration({ ios: { module: "X", sceneSubscribers: ["A;B"] } }, "p")).toThrow("type name");
});

it("matches the declaration the core package ships", () => {
  const core = JSON.parse(readFileSync(join(import.meta.dirname, "../../flyck-module.json"), "utf8"));
  const parsed = parseModuleDeclaration(core, "flyck");
  expect(parsed.ios?.module).toBe("Flyck");
  expect(parsed.ios?.appDelegateSubscribers[0]).toEqual({
    className: "TelemetryAppDelegateSubscriber",
    early: true,
  });
});

it("lists no background task subscribers, and the entry reads no task files, for an app without @flyck/tasks", () => {
  const core = parseModuleDeclaration(
    JSON.parse(readFileSync(join(import.meta.dirname, "../../flyck-module.json"), "utf8")),
    "flyck",
  );
  const swift = swiftSubscribers([{ packageName: "flyck", declaration: core }]);
  expect(swift).not.toContain("BackgroundTasksAppDelegateSubscriber");
  expect(swift).not.toContain("TransfersAppDelegateSubscriber");
  expect(swift).not.toContain("import FlyckTasks");
  const entry = readFileSync(join(import.meta.dirname, "../entry/index.tsx"), "utf8");
  expect(entry).not.toContain("virtual:flyck/tasks");
});

it("lists no Spotlight result subscribers for an app without @flyck/spotlight", () => {
  const core = parseModuleDeclaration(
    JSON.parse(readFileSync(join(import.meta.dirname, "../../flyck-module.json"), "utf8")),
    "flyck",
  );
  const declarations = [{ packageName: "flyck", declaration: core }];
  expect(swiftSubscribers(declarations)).not.toContain("SearchIndex");
  expect(kotlinSubscribers(declarations)).not.toContain("SearchIndex");
  const swift = readFileSync(join(import.meta.dirname, "../../ios/Subscribers/InTreeSceneSubscribers.swift"), "utf8");
  expect(swift).not.toContain("CoreSpotlight");
});

it("lists the Spotlight result subscribers @flyck/spotlight declares", () => {
  const spotlight = parseModuleDeclaration(
    JSON.parse(readFileSync(join(import.meta.dirname, "../../../spotlight/flyck-module.json"), "utf8")),
    "@flyck/spotlight",
  );
  const declarations = [{ packageName: "@flyck/spotlight", declaration: spotlight }];
  expect(swiftSubscribers(declarations)).toContain("SearchIndexSceneSubscriber()");
  expect(swiftSubscribers(declarations)).toContain("import FlyckSpotlight");
  expect(kotlinSubscribers(declarations)).toContain("com.margelo.nitro.flyck_spotlight.SearchIndexActivityListener");
});

it("covers screens hidden in the app switcher on both platforms for an app without @flyck/auth", () => {
  const core = parseModuleDeclaration(
    JSON.parse(readFileSync(join(import.meta.dirname, "../../flyck-module.json"), "utf8")),
    "flyck",
  );
  const declarations = [{ packageName: "flyck", declaration: core }];
  expect(swiftSubscribers(declarations)).toContain("ScreenSecuritySceneSubscriber()");
  expect(swiftSubscribers(declarations)).not.toContain("FlyckAuth");
  expect(kotlinSubscribers(declarations)).toContain("com.margelo.nitro.flyck.PrivacyActivityListener()");
  // The core subscribers cover and uncover; nothing from auth takes part.
  const swift = readFileSync(join(import.meta.dirname, "../../ios/Subscribers/InTreeSceneSubscribers.swift"), "utf8");
  const scene = swift.slice(swift.indexOf("class ScreenSecuritySceneSubscriber"));
  expect(scene).toContain("PrivacyShield.shared.cover(scene)");
  expect(scene).toContain("PrivacyShield.shared.uncoverScreen(scene)");
  const kotlin = readFileSync(
    join(import.meta.dirname, "../../android/src/main/java/com/margelo/nitro/flyck/InTreeActivityListeners.kt"),
    "utf8",
  );
  const listener = kotlin.slice(kotlin.indexOf("class PrivacyActivityListener"));
  for (const call of [
    "PrivacyShield.apply(activity)",
    "PrivacyShield.onBackground(activity)",
    "PrivacyShield.onForeground()",
    "PrivacyShield.onDestroyed(activity)",
  ]) {
    expect(listener).toContain(call);
  }
});

it("leaves the switcher cover to the core: @flyck/auth adds only its lock", () => {
  const auth = readFileSync(join(import.meta.dirname, "../../../auth/flyck-module.json"), "utf8");
  expect(auth).not.toContain("BiometricSceneSubscriber");
  expect(auth).not.toContain("BiometricActivityListener");
  const listeners = readFileSync(
    join(
      import.meta.dirname,
      "../../../auth/android/src/main/java/com/margelo/nitro/flyck_auth/AuthActivityListeners.kt",
    ),
    "utf8",
  );
  // No double cover: only the core's listener drives the switcher cover.
  expect(listeners).not.toMatch(/PrivacyShield\.(apply|onBackground|onForeground|onDestroyed)/);
  expect(listeners).toContain("LockCover.reattach(activity)");
});
