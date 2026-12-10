#!/usr/bin/env node
import { relative } from "node:path";
import { parseOptions } from "../plugin/options";
import { ensurePublicDirectory, missingPublicDirectory, publicIcon, publicSplash } from "../plugin/public";
import { doctorLinking } from "./linking";
import { runSetup } from "./setup";
import { readSetupOptions } from "./entries";
import { applyRoutesDirectory, doctorConventions } from "./conventions";
import { readPluginEntry } from "./splash";
import { contributedLinking, discoverModules, type DiscoveredModule } from "./discover";
import { inTreeModules } from "./in-tree";
import { doctorPackages } from "./doctor";
import { doctorCapabilities } from "./capabilities";
import { doctorSubscribers } from "./subscribers";
import { release } from "./release";
import { size } from "./size";
import { parsePrepareArgs, runPrepare } from "./prepare";
import { addFeature, ensureNativeDependencies, installDependencies } from "./add";

function report(command: string, root: string, written: readonly string[]) {
  console.log(
    written.length === 0
      ? `flyck ${command}: native files are up to date.`
      : `flyck ${command}: wrote\n${written.map((path) => `  ${relative(root, path)}`).join("\n")}`,
  );
}
function pluginOptions(root: string) {
  const entry = readPluginEntry(root);
  if (entry === undefined) throw new Error('app.json has no "flyck/plugin" entry in bundler.plugins.');
  const options = parseOptions(entry);
  // app.json's asset paths are relative to public/; every writer reads them resolved.
  return readSetupOptions(root, {
    ...options,
    splash: publicSplash(root, options.splash),
    icon: publicIcon(root, options.icon),
  });
}
async function modulesFor(root: string): Promise<DiscoveredModule[]> {
  return [...inTreeModules, ...(await discoverModules(root))];
}
async function setup(root: string) {
  const publicWritten = ensurePublicDirectory(root);
  const promoted = ensureNativeDependencies(root);
  if (promoted.length > 0) installDependencies(root);
  const result = runSetup(root, pluginOptions(root), await modulesFor(root));
  result.written.unshift(...publicWritten, ...promoted);
  return result;
}
async function main(argv: readonly string[]): Promise<number> {
  const [command] = argv;
  const root = process.cwd();
  if (command === "add") {
    if (argv.length !== 2) throw new Error("Usage: flyck add <name>");
    const result = await addFeature(root, argv[1]!, { setup: () => setup(root) });
    report(command, root, result.written);
    for (const note of result.notes) console.log(`  todo: ${note}`);
    return 0;
  }
  if (command === "setup") {
    const routesFlag = argv.indexOf("--routes");
    const routes = routesFlag === -1 ? undefined : argv[routesFlag + 1];
    if (routesFlag !== -1 && (routes === undefined || routes.startsWith("-")))
      throw new Error("flyck setup: --routes needs a folder, such as --routes app.");
    const routesWritten = routes === undefined ? [] : applyRoutesDirectory(root, routes);
    const result = await setup(root);
    report(command, root, [...routesWritten, ...result.written]);
    for (const note of result.notes) console.log(`  todo: ${note}`);
    return 0;
  }
  if (command === "release") return release(root, argv.slice(1));
  if (command === "size") return size(root, argv.slice(1));
  const modules = await modulesFor(root);
  if (command === "prepare") return runPrepare(root, modules, parsePrepareArgs(argv.slice(1)));
  if (command === "doctor") {
    const missingPublic = missingPublicDirectory(root);
    if (missingPublic !== undefined) {
      console.log(`flyck doctor:\n  ${missingPublic}`);
      return 1;
    }
    const options = pluginOptions(root);
    const problems = [
      ...doctorPackages(root),
      ...doctorSubscribers(root),
      ...doctorLinking(root, contributedLinking(root, options.linking, modules)),
      ...modules.flatMap(({ module }) => (module.doctor ?? []).flatMap((check) => check(root, options))),
    ];
    for (const warning of doctorConventions(root, options)) console.log(`flyck doctor: warning: ${warning}`);
    // Missing Nitro UI support degrades a feature; it isn't drift, so it never fails doctor.
    const unsupported = doctorCapabilities(root);
    if (unsupported.length > 0)
      console.log(
        `flyck doctor: warning: the installed Nitro UI lacks these features:\n${unsupported.map((line) => `  ${line}`).join("\n")}`,
      );
    console.log(
      problems.length === 0
        ? "flyck doctor: the native files match app.json."
        : `flyck doctor:\n${problems.map((line) => `  ${line}`).join("\n")}`,
    );
    return problems.length === 0 ? 0 : 1;
  }
  const commands = modules.flatMap(({ module }) => module.commands ?? []);
  const names = new Set(["add", "setup", "prepare", "doctor", "release", "size"]);
  for (const contribution of commands) {
    if (names.has(contribution.name)) throw new Error(`Duplicate CLI command: ${contribution.name}`);
    names.add(contribution.name);
  }
  const contribution = commands.find((entry) => entry.name === command);
  if (contribution !== undefined) return contribution.run(root, argv.slice(1));
  console.log(
    `Usage: flyck <command>\n\nCommands:\n  add <name>    Install a feature, register its plugin and run setup.\n  setup [--routes <dir>]    Write native settings and generated subscribers. Commit the result.\n  prepare [--check] [--skip-native]    Sync app.json native modules from package options and imports, then run nitro-ui prepare.\n  doctor    Report package and native configuration drift.\n  release ios|android    Build a signed .ipa, .aab or .apk into dist/release/<platform>/.\n  size [artifact]    Break down a release build: JS bundle, native libraries, resources, fonts.\n${commands.map((entry) => `  ${entry.name}    ${entry.description}`).join("\n")}`,
  );
  return command === undefined || command === "--help" ? 0 : 1;
}
try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  console.error(`flyck: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
