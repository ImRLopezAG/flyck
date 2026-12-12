import { createHash } from "node:crypto";

/**
 * Text edits to an Xcode `project.pbxproj`, enough to add an app extension target. The repo's
 * other writers edit pbxproj text in place too; this keeps the file's formatting and every object
 * the app owns, and only inserts objects whose ids it derives from the extension's name, so a
 * second run finds them and changes nothing.
 */

/** A stable 24-digit object id for `parts`, so reruns produce the same ids. */
export function objectId(...parts: string[]): string {
  return createHash("sha1")
    .update(`flyck:${parts.join(":")}`)
    .digest("hex")
    .slice(0, 24)
    .toUpperCase();
}

const escapeId = (id: string) => id.replace(/[^0-9A-Za-z]/g, "");

/** The body of the top-level object `id`, without its braces, or undefined. */
export function objectBody(pbxproj: string, id: string): string | undefined {
  const match = new RegExp(`\\n\\t\\t${escapeId(id)}(?: /\\*[^\\n]*?\\*/)? = \\{\\n([\\s\\S]*?)\\n\\t\\t\\};`).exec(
    pbxproj,
  );
  return match?.[1];
}

/** Every top-level object id with its `isa`. */
export function objects(pbxproj: string): { id: string; isa: string; body: string }[] {
  const found: { id: string; isa: string; body: string }[] = [];
  for (const match of pbxproj.matchAll(/\n\t\t([0-9A-Za-z]+)(?: \/\*[^\n]*?\*\/)? = \{\n([\s\S]*?)\n\t\t\};/g)) {
    const isa = /\bisa = (\w+);/.exec(match[2]!)?.[1];
    if (isa !== undefined) found.push({ id: match[1]!, isa, body: match[2]! });
  }
  return found;
}

/** The ids in a `key = ( … );` list of an object body. */
export function listIds(body: string, key: string): string[] {
  const list = new RegExp(`\\n\\t\\t\\t${key} = \\(\\n([\\s\\S]*?)\\n?\\t\\t\\t\\);`).exec(`\n${body}`);
  if (list === null) return [];
  return [...list[1]!.matchAll(/^\s*"?([0-9A-Za-z]+)"?(?: \/\*.*?\*\/)?,/gm)].map((match) => match[1]!);
}

/** A build setting's value in a configuration body, without quotes. */
export function buildSetting(body: string, key: string): string | undefined {
  const match = new RegExp(
    `\\n\\t\\t\\t\\t"?${key.replace(/[[\]]/g, "\\$&")}"? = ("(?:[^"\\\\]|\\\\.)*"|[^;\\n]*);`,
  ).exec(`\n${body}`);
  if (match === null) return undefined;
  const value = match[1]!;
  return value.startsWith('"') ? value.slice(1, -1) : value;
}

/** `pbxproj` with `entries` added to the `isa` section, which is created in order if missing. */
export function addToSection(pbxproj: string, isa: string, entries: readonly string[]): string {
  if (entries.length === 0) return pbxproj;
  const text = entries.join("");
  const end = `/* End ${isa} section */`;
  const at = pbxproj.indexOf(end);
  if (at !== -1) return pbxproj.slice(0, at) + text + pbxproj.slice(at);
  const section = `/* Begin ${isa} section */\n${text}/* End ${isa} section */\n\n`;
  // Xcode keeps sections in name order; put the new one before the first that sorts after it.
  for (const match of pbxproj.matchAll(/^\/\* Begin (\w+) section \*\/$/gm)) {
    if (match[1]! > isa) return pbxproj.slice(0, match.index) + section + pbxproj.slice(match.index);
  }
  const close = pbxproj.lastIndexOf("\n\t};\n\trootObject");
  if (close === -1) throw new Error("project.pbxproj has no objects list.");
  return `${pbxproj.slice(0, close + 1)}\n${section.trimEnd()}\n${pbxproj.slice(close + 1)}`;
}

/** `pbxproj` with `item` appended to the `key` list of object `id`, creating the list if missing. */
export function appendToList(pbxproj: string, id: string, key: string, item: string): string {
  const head = new RegExp(`\\n\\t\\t${escapeId(id)}(?: /\\*[^\\n]*?\\*/)? = \\{\\n`).exec(pbxproj);
  if (head === null) throw new Error(`project.pbxproj has no object ${id}.`);
  const start = head.index + head[0].length;
  const end = pbxproj.indexOf("\n\t\t};", start);
  const body = pbxproj.slice(start, end);
  const list = new RegExp(`\\t\\t\\t${key} = \\(\\n([\\s\\S]*?)\\t\\t\\t\\);`).exec(body);
  if (list === null) {
    const added = `\n\t\t\t${key} = (\n\t\t\t\t${item},\n\t\t\t);`;
    return pbxproj.slice(0, end) + added + pbxproj.slice(end);
  }
  const at = start + list.index + list[0].length - "\t\t\t);".length;
  return `${pbxproj.slice(0, at)}\t\t\t\t${item},\n${pbxproj.slice(at)}`;
}

/** The project's application target: its id, name and configuration bodies. */
export function appTarget(pbxproj: string) {
  const all = objects(pbxproj);
  const target = all.find(
    (entry) =>
      entry.isa === "PBXNativeTarget" && entry.body.includes('productType = "com.apple.product-type.application";'),
  );
  if (target === undefined) throw new Error("project.pbxproj has no iOS application target.");
  const name = /\n\t\t\tname = "?([^";\n]+)"?;/.exec(`\n${target.body}`)?.[1] ?? "App";
  const listId = /buildConfigurationList = ([0-9A-Za-z]+)/.exec(target.body)?.[1];
  const list = listId === undefined ? undefined : objectBody(pbxproj, listId);
  const configurations = (list === undefined ? [] : listIds(list, "buildConfigurations")).map((id) => {
    const body = objectBody(pbxproj, id) ?? "";
    return { id, name: /\n\t\t\tname = (\w+);/.exec(`\n${body}`)?.[1] ?? "", body };
  });
  return { id: target.id, name, body: target.body, configurations };
}

export interface ExtensionTarget {
  /** The target and product name, such as `ScoreWidget`. */
  target: string;
  /** The folder under ios/ holding the extension's files, which Xcode keeps in sync. */
  folder: string;
  bundleId: string;
  /** Files in `folder` that are not build inputs, such as Info.plist. */
  excluded: readonly string[];
  /** Build settings both configurations share. */
  settings: Readonly<Record<string, string | readonly string[]>>;
}

const quote = (value: string) =>
  /^[A-Za-z0-9_$./-]+$/.test(value) && !value.includes("$(") ? value : JSON.stringify(value);

function settingLines(settings: ExtensionTarget["settings"]): string {
  return Object.keys(settings)
    .sort()
    .map((key) => {
      const value = settings[key]!;
      const name = /^[A-Za-z0-9_]+$/.test(key) ? key : JSON.stringify(key);
      if (typeof value === "string") return `\t\t\t\t${name} = ${quote(value)};\n`;
      return `\t\t\t\t${name} = (\n${value.map((item) => `\t\t\t\t\t${quote(item)},\n`).join("")}\t\t\t\t);\n`;
    })
    .join("");
}

/**
 * `pbxproj` with an app extension target built from `ios/<folder>`, a dependency of the app target
 * and embedded in it. Unchanged when the target already exists, by its id or by its name.
 */
export function withExtensionTarget(pbxproj: string, extension: ExtensionTarget): string {
  const version = Number(/objectVersion = (\d+);/.exec(pbxproj)?.[1] ?? 0);
  if (version < 77)
    throw new Error(
      `project.pbxproj is objectVersion ${version}; widget targets need an Xcode 16 project (objectVersion 77 or later), which keeps folders in sync.`,
    );
  const { target, folder, bundleId } = extension;
  const id = (role: string) => objectId("extension", target, role);
  const all = objects(pbxproj);
  if (all.some((entry) => entry.id === id("target"))) return pbxproj;
  if (
    all.some(
      (entry) =>
        entry.isa === "PBXNativeTarget" && new RegExp(`\\n\\t\\t\\tname = "?${target}"?;`).test(`\n${entry.body}`),
    )
  )
    return pbxproj;
  const app = appTarget(pbxproj);
  const rootId = /rootObject = ([0-9A-Za-z]+)/.exec(pbxproj)?.[1];
  const root = rootId === undefined ? undefined : objectBody(pbxproj, rootId);
  if (rootId === undefined || root === undefined) throw new Error("project.pbxproj has no project object.");
  const mainGroup = /mainGroup = ([0-9A-Za-z]+)/.exec(root)?.[1];
  const products = /productRefGroup = ([0-9A-Za-z]+)/.exec(root)?.[1];
  const product = `${target}.appex`;
  const settings = (configuration: string) =>
    settingLines({
      ...extension.settings,
      PRODUCT_BUNDLE_IDENTIFIER: bundleId,
      ...(configuration === "Debug" ? { SWIFT_ACTIVE_COMPILATION_CONDITIONS: "DEBUG $(inherited)" } : {}),
    });
  const configurations = (
    app.configurations.length > 0 ? app.configurations.map((entry) => entry.name) : ["Debug", "Release"]
  ).filter((name) => name !== "");

  // The app's embed phase for extensions, or a new one.
  const embedExisting = listIds(app.body, "buildPhases").find((phase) => {
    const body = objectBody(pbxproj, phase);
    return body?.includes("isa = PBXCopyFilesBuildPhase;") === true && /dstSubfolderSpec = 13;/.test(body);
  });
  const embed = embedExisting ?? objectId("extension", "embed", app.id);

  let next = pbxproj;
  next = addToSection(next, "PBXBuildFile", [
    `\t\t${id("embedFile")} /* ${product} in Embed Foundation Extensions */ = {isa = PBXBuildFile; fileRef = ${id("product")} /* ${product} */; settings = {ATTRIBUTES = (RemoveHeadersOnCopy, ); }; };\n`,
  ]);
  next = addToSection(next, "PBXContainerItemProxy", [
    `\t\t${id("proxy")} /* PBXContainerItemProxy */ = {\n\t\t\tisa = PBXContainerItemProxy;\n\t\t\tcontainerPortal = ${rootId} /* Project object */;\n\t\t\tproxyType = 1;\n\t\t\tremoteGlobalIDString = ${id("target")};\n\t\t\tremoteInfo = ${quote(target)};\n\t\t};\n`,
  ]);
  if (embedExisting === undefined) {
    next = addToSection(next, "PBXCopyFilesBuildPhase", [
      `\t\t${embed} /* Embed Foundation Extensions */ = {\n\t\t\tisa = PBXCopyFilesBuildPhase;\n\t\t\tbuildActionMask = 2147483647;\n\t\t\tdstPath = "";\n\t\t\tdstSubfolderSpec = 13;\n\t\t\tfiles = (\n\t\t\t);\n\t\t\tname = "Embed Foundation Extensions";\n\t\t\trunOnlyForDeploymentPostprocessing = 0;\n\t\t};\n`,
    ]);
  }
  next = appendToList(next, embed, "files", `${id("embedFile")} /* ${product} in Embed Foundation Extensions */`);
  next = addToSection(next, "PBXFileReference", [
    `\t\t${id("product")} /* ${product} */ = {isa = PBXFileReference; explicitFileType = "wrapper.app-extension"; includeInIndex = 0; path = ${quote(product)}; sourceTree = BUILT_PRODUCTS_DIR; };\n`,
  ]);
  next = addToSection(next, "PBXFileSystemSynchronizedBuildFileExceptionSet", [
    `\t\t${id("exceptions")} /* Exceptions for "${folder}" folder in "${target}" target */ = {\n\t\t\tisa = PBXFileSystemSynchronizedBuildFileExceptionSet;\n\t\t\tmembershipExceptions = (\n${extension.excluded.map((file) => `\t\t\t\t${quote(file)},\n`).join("")}\t\t\t);\n\t\t\ttarget = ${id("target")} /* ${target} */;\n\t\t};\n`,
  ]);
  next = addToSection(next, "PBXFileSystemSynchronizedRootGroup", [
    `\t\t${id("group")} /* ${folder} */ = {\n\t\t\tisa = PBXFileSystemSynchronizedRootGroup;\n\t\t\texceptions = (\n\t\t\t\t${id("exceptions")} /* Exceptions for "${folder}" folder in "${target}" target */,\n\t\t\t);\n\t\t\tpath = ${quote(folder)};\n\t\t\tsourceTree = "<group>";\n\t\t};\n`,
  ]);
  const phase = (role: string, isa: string, name: string) =>
    `\t\t${id(role)} /* ${name} */ = {\n\t\t\tisa = ${isa};\n\t\t\tbuildActionMask = 2147483647;\n\t\t\tfiles = (\n\t\t\t);\n\t\t\trunOnlyForDeploymentPostprocessing = 0;\n\t\t};\n`;
  next = addToSection(next, "PBXFrameworksBuildPhase", [phase("frameworks", "PBXFrameworksBuildPhase", "Frameworks")]);
  next = addToSection(next, "PBXNativeTarget", [
    `\t\t${id("target")} /* ${target} */ = {\n\t\t\tisa = PBXNativeTarget;\n\t\t\tbuildConfigurationList = ${id("configurations")} /* Build configuration list for PBXNativeTarget "${target}" */;\n\t\t\tbuildPhases = (\n\t\t\t\t${id("sources")} /* Sources */,\n\t\t\t\t${id("frameworks")} /* Frameworks */,\n\t\t\t\t${id("resources")} /* Resources */,\n\t\t\t);\n\t\t\tbuildRules = (\n\t\t\t);\n\t\t\tdependencies = (\n\t\t\t);\n\t\t\tfileSystemSynchronizedGroups = (\n\t\t\t\t${id("group")} /* ${folder} */,\n\t\t\t);\n\t\t\tname = ${quote(target)};\n\t\t\tpackageProductDependencies = (\n\t\t\t);\n\t\t\tproductName = ${quote(target)};\n\t\t\tproductReference = ${id("product")} /* ${product} */;\n\t\t\tproductType = "com.apple.product-type.app-extension";\n\t\t};\n`,
  ]);
  next = addToSection(next, "PBXResourcesBuildPhase", [phase("resources", "PBXResourcesBuildPhase", "Resources")]);
  next = addToSection(next, "PBXSourcesBuildPhase", [phase("sources", "PBXSourcesBuildPhase", "Sources")]);
  next = addToSection(next, "PBXTargetDependency", [
    `\t\t${id("dependency")} /* PBXTargetDependency */ = {\n\t\t\tisa = PBXTargetDependency;\n\t\t\ttarget = ${id("target")} /* ${target} */;\n\t\t\ttargetProxy = ${id("proxy")} /* PBXContainerItemProxy */;\n\t\t};\n`,
  ]);
  next = addToSection(
    next,
    "XCBuildConfiguration",
    configurations.map(
      (name) =>
        `\t\t${id(`configuration:${name}`)} /* ${name} configuration for PBXNativeTarget "${target}" */ = {\n\t\t\tisa = XCBuildConfiguration;\n\t\t\tbuildSettings = {\n${settings(name)}\t\t\t};\n\t\t\tname = ${name};\n\t\t};\n`,
    ),
  );
  next = addToSection(next, "XCConfigurationList", [
    `\t\t${id("configurations")} /* Build configuration list for PBXNativeTarget "${target}" */ = {\n\t\t\tisa = XCConfigurationList;\n\t\t\tbuildConfigurations = (\n${configurations.map((name) => `\t\t\t\t${id(`configuration:${name}`)} /* ${name} configuration for PBXNativeTarget "${target}" */,\n`).join("")}\t\t\t);\n\t\t\tdefaultConfigurationName = Release;\n\t\t};\n`,
  ]);
  // The app builds the extension first, then embeds it after its other phases.
  if (embedExisting === undefined)
    next = appendToList(next, app.id, "buildPhases", `${embed} /* Embed Foundation Extensions */`);
  next = appendToList(next, app.id, "dependencies", `${id("dependency")} /* PBXTargetDependency */`);
  next = appendToList(next, rootId, "targets", `${id("target")} /* ${target} */`);
  if (mainGroup !== undefined) {
    // The folder group goes before Products, which Xcode lists last.
    const children = listIds(objectBody(next, mainGroup) ?? "", "children");
    next =
      products !== undefined && children.includes(products)
        ? next.replace(
            new RegExp(
              `(\\n\\t\\t${mainGroup}(?: /\\*[^\\n]*?\\*/)? = \\{[\\s\\S]*?children = \\([\\s\\S]*?)(\\n\\t\\t\\t\\t${products}\\b)`,
            ),
            `$1\n\t\t\t\t${id("group")} /* ${folder} */,$2`,
          )
        : appendToList(next, mainGroup, "children", `${id("group")} /* ${folder} */`);
  }
  if (products !== undefined) next = appendToList(next, products, "children", `${id("product")} /* ${product} */`);
  return next;
}

/**
 * `pbxproj` whose app target signs with `path` (relative to ios/) in every configuration that
 * names no entitlements yet. One that names other entitlements is the app's choice and is kept.
 */
export function withAppEntitlements(pbxproj: string, path: string): { text: string; others: string[] } {
  const app = appTarget(pbxproj);
  let text = pbxproj;
  const others: string[] = [];
  for (const configuration of app.configurations) {
    const current = buildSetting(configuration.body, "CODE_SIGN_ENTITLEMENTS");
    if (current !== undefined) {
      if (current !== path) others.push(current);
      continue;
    }
    const head = new RegExp(
      `(\\n\\t\\t${configuration.id}(?: /\\*[^\\n]*?\\*/)? = \\{\\n[\\s\\S]*?buildSettings = \\{\\n)`,
    );
    text = text.replace(head, `$1\t\t\t\tCODE_SIGN_ENTITLEMENTS = ${quote(path)};\n`);
  }
  return { text, others: [...new Set(others)] };
}
