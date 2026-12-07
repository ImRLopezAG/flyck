import { existsSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { directDependencies, packageFolder } from "./discover";
import { iosAppFolder } from "../cli-kit/paths";
import { type Output } from "../cli-kit/apply";

/**
 * Native lifecycle subscribers: each installed package that hooks app start-up, URLs, push or
 * scene and activity events declares its classes in a `flyck-module.json` at its root.
 * `flyck setup` lists them in a generated `FlyckSubscribers` file in the app, which the core's
 * app delegate, scene delegate and activity read, so the app never edits those classes.
 */
export interface SubscriberEntry {
  className: string;
  /** Runs before the others at launch, such as crash reporting, which must start before the bundle loads. */
  early: boolean;
}

export interface ModuleDeclaration {
  ios?: { module: string; appDelegateSubscribers: SubscriberEntry[]; sceneSubscribers: SubscriberEntry[] };
  android?: { activityListeners: string[] };
}

export interface InstalledDeclaration {
  packageName: string;
  declaration: ModuleDeclaration;
}

const CORE = "flyck";
const SWIFT_NAME = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$/;
const KOTLIN_NAME = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)+$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Checks one package's `flyck-module.json`; errors name the package and the field. */
export function parseModuleDeclaration(value: unknown, packageName: string): ModuleDeclaration {
  const fail = (field: string, problem: string): never => {
    throw new Error(`${packageName}/flyck-module.json: ${field} ${problem}`);
  };
  if (!isRecord(value)) fail("the file", "must hold an object.");
  const json = value as Record<string, unknown>;
  const list = (owner: Record<string, unknown>, field: string, path: string): unknown[] => {
    const entries = owner[field] ?? [];
    if (!Array.isArray(entries)) fail(path, "must be an array.");
    return entries as unknown[];
  };
  const result: ModuleDeclaration = {};
  if (json.ios !== undefined) {
    if (!isRecord(json.ios)) fail("ios", "must be an object.");
    const ios = json.ios as Record<string, unknown>;
    if (typeof ios.module !== "string" || !SWIFT_NAME.test(ios.module) || ios.module.includes(".")) {
      fail("ios.module", "must name the Swift module that holds the subscribers.");
    }
    const entries = (field: string): SubscriberEntry[] =>
      list(ios, field, `ios.${field}`).map((entry, index) => {
        const path = `ios.${field}[${index}]`;
        const className = typeof entry === "string" ? entry : isRecord(entry) ? entry.class : undefined;
        if (typeof className !== "string" || !SWIFT_NAME.test(className)) fail(path, "must be a Swift type name.");
        const priority = isRecord(entry) ? (entry.priority ?? "normal") : "normal";
        if (priority !== "early" && priority !== "normal") fail(`${path}.priority`, 'must be "early" or "normal".');
        return { className: className as string, early: priority === "early" };
      });
    result.ios = {
      module: ios.module as string,
      appDelegateSubscribers: entries("appDelegateSubscribers"),
      sceneSubscribers: entries("sceneSubscribers"),
    };
  }
  if (json.android !== undefined) {
    if (!isRecord(json.android)) fail("android", "must be an object.");
    const android = json.android as Record<string, unknown>;
    result.android = {
      activityListeners: list(android, "activityListeners", "android.activityListeners").map((entry, index) => {
        if (typeof entry !== "string" || !KOTLIN_NAME.test(entry)) {
          fail(`android.activityListeners[${index}]`, "must be a fully qualified Kotlin class name.");
        }
        return entry as string;
      }),
    };
  }
  return result;
}

/** The declarations of the app's dependencies that ship a `flyck-module.json`: the core first, then by name. */
export function readModuleDeclarations(root: string): InstalledDeclaration[] {
  const path = join(root, "package.json");
  // An app without a package.json has no installed packages to declare subscribers.
  const manifest = (existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {}) as {
    dependencies?: Record<string, string>;
    optionalDependencies?: Record<string, string>;
  };
  const names = Object.keys(directDependencies(manifest)).sort((a, b) =>
    a === CORE ? -1 : b === CORE ? 1 : a < b ? -1 : a > b ? 1 : 0,
  );
  const found: InstalledDeclaration[] = [];
  for (const packageName of names) {
    const folder = packageFolder(root, packageName);
    const path = folder === undefined ? undefined : join(folder, "flyck-module.json");
    if (path === undefined || !existsSync(path)) continue;
    found.push({
      packageName,
      declaration: parseModuleDeclaration(JSON.parse(readFileSync(path, "utf8")), packageName),
    });
  }
  return found;
}

/** Early entries first; otherwise package order, then each package's own order. */
const ordered = (entries: SubscriberEntry[]) => [
  ...entries.filter((entry) => entry.early),
  ...entries.filter((entry) => !entry.early),
];

const HEADER = "Generated by `flyck setup` from the installed packages' flyck-module.json. Do not edit.";

const items = (values: readonly string[]) =>
  values.length === 0 ? "[]" : `[\n${values.map((value) => `    ${value}(),\n`).join("")}  ]`;

export function swiftSubscribers(declarations: readonly InstalledDeclaration[]): string {
  const ios = declarations.flatMap(({ declaration }) => (declaration.ios === undefined ? [] : [declaration.ios]));
  const modules = [...new Set(["Flyck", ...ios.map((entry) => entry.module)])].sort();
  const app = ordered(ios.flatMap((entry) => entry.appDelegateSubscribers)).map((entry) => entry.className);
  const scene = ordered(ios.flatMap((entry) => entry.sceneSubscribers)).map((entry) => entry.className);
  return `// ${HEADER}
${modules.map((module) => `import ${module}\n`).join("")}import Foundation

@objc(FlyckSubscribers)
final class FlyckSubscribers: NSObject, FlyckSubscriberList {
  static let appDelegateSubscribers: [any FlyckAppDelegateSubscriber] = ${items(app)}
  static let sceneSubscribers: [any FlyckSceneSubscriber] = ${items(scene)}
}
`;
}

export function kotlinSubscribers(declarations: readonly InstalledDeclaration[]): string {
  const listeners = declarations.flatMap(({ declaration }) => declaration.android?.activityListeners ?? []);
  const list =
    listeners.length === 0 ? "listOf()" : `listOf(\n${listeners.map((name) => `    ${name}(),\n`).join("")}  )`;
  return `// ${HEADER}
package dev.flyck.generated

import com.margelo.nitro.flyck.FlyckActivityListener
import com.margelo.nitro.flyck.FlyckSubscriberList

object FlyckSubscribers : FlyckSubscriberList {
  override val activityListeners: List<FlyckActivityListener> = ${list}
}
`;
}

/** The generated subscriber files for each platform folder the app has. */
export function planSubscribers(root: string): { outputs: Output[] } {
  const declarations = readModuleDeclarations(root);
  const outputs: Output[] = [];
  if (existsSync(join(root, "ios"))) {
    outputs.push({ path: join(iosAppFolder(root), "FlyckSubscribers.swift"), text: swiftSubscribers(declarations) });
  }
  if (existsSync(join(root, "android/app"))) {
    outputs.push({
      path: join(root, "android/app/src/main/java/dev/flyck/generated/FlyckSubscribers.kt"),
      text: kotlinSubscribers(declarations),
    });
  }
  return { outputs };
}

/** Compare the exact generated lists, including subscribers removed by an uninstall. */
export function doctorSubscribers(root: string): string[] {
  return planSubscribers(root)
    .outputs.filter(
      (output) => "text" in output && (!existsSync(output.path) || readFileSync(output.path, "utf8") !== output.text),
    )
    .map(
      (output) =>
        `${relative(root, output.path)} differs from installed flyck-module.json declarations; run flyck setup.`,
    );
}
