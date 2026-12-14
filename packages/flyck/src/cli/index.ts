#!/usr/bin/env node
import { relative } from "node:path";
import { parseOptions } from "../plugin/options";
import { ensurePublicDirectory, publicIcon, publicSplash } from "../plugin/public";
import { runSetup } from "./setup";
import { readSetupOptions } from "./entries";
import { applyRoutesDirectory } from "./conventions";
import { readPluginEntry } from "./splash";
import { discoverModules, type DiscoveredModule } from "./discover";
import { inTreeModules } from "./in-tree";
import { developer, developerHelp } from "./developer";
import { doctor, doctorUsage, parseDoctorArgs } from "./doctor-run";
import { release } from "./release";
import { size } from "./size";
import { parsePrepareArgs, runPrepare } from "./prepare";
import { addFeature, ensureNativeDependencies, installDependencies, runGenerator } from "./add";
import { ai } from "./ai";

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
  // Before plugin discovery: the agent tools never import installed plugins.
  if (command === "ai") return ai(root, argv.slice(1));
  if (command && Object.hasOwn(developerHelp, command))
    return developer(root, command as keyof typeof developerHelp, argv.slice(1));
  if (command === "doctor") {
    if (argv.includes("--help") || argv.includes("-h")) {
      console.log(doctorUsage);
      return 0;
    }
    parseDoctorArgs(argv.slice(1));
  }
  if (command === "add" && argv.length === 3) {
    const result = await runGenerator(root, argv[1]!, argv[2]!, await modulesFor(root));
    report(command, root, result.written);
    for (const note of result.notes) console.log(`  todo: ${note}`);
    return 0;
  }
  if (command === "add") {
    if (argv.length !== 2) throw new Error("Usage: flyck add <feature> | flyck add <kind> <name>");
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
  if (command === "doctor") return doctor(root, argv.slice(1), modules, () => pluginOptions(root));
  const commands = modules.flatMap(({ module }) => module.commands ?? []);
  const generators = modules
    .flatMap(({ module }) => module.generators ?? [])
    .map((entry) => `  add ${entry.name} ${entry.argument}    ${entry.description}\n`)
    .join("");
  const names = new Set(["ai", "add", "setup", "prepare", "doctor", "release", "size", ...Object.keys(developerHelp)]);
  for (const contribution of commands) {
    if (names.has(contribution.name)) throw new Error(`Duplicate CLI command: ${contribution.name}`);
    names.add(contribution.name);
  }
  const contribution = commands.find((entry) => entry.name === command);
  if (contribution !== undefined) return contribution.run(root, argv.slice(1));
  console.log(
    `Usage: flyck <command>\n\nCommands:\n  add <name>    Install a feature, register its plugin and run setup.\n${generators}  setup [--routes <dir>]    Write native settings and generated subscribers. Commit the result.\n  prepare [--check] [--skip-native]    Sync app.json native modules from package options and imports, then run nitro-ui prepare.\n  doctor [--deep] [--json] [--platform ios|android] [--skip-toolchain]    Check the toolchain, native build, versions, app config and native files.\n  release ios|android    Build a signed .ipa, .aab or .apk into dist/release/<platform>/.\n  size [artifact]    Break down a release build: JS bundle, native libraries, resources, fonts.\n  ai <command>    Read-only agent tools: MCP server, project context, routes, diagnostics, docs search.\n${Object.entries(
      developerHelp,
    )
      .map(([name, help]) => `  ${name} ${help} [--json]\n`)
      .join("")}${commands.map((entry) => `  ${entry.name}    ${entry.description}`).join("\n")}`,
  );
  return command === undefined || command === "--help" ? 0 : 1;
}
try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  if (process.argv.includes("--json")) console.log(JSON.stringify({ command: process.argv[2], error: message }));
  else console.error(`flyck: ${message}`);
  process.exitCode = 1;
}
