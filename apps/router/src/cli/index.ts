#!/usr/bin/env node
import { relative } from "node:path";
import { parseOptions } from "../plugin/options";
import { doctorLinking, planLinking } from "./linking";
import { applySplash, planSplash, readPluginEntry, readSplashOptions } from "./splash";

const usage = `Usage: nitro-router <command>

Commands:
  setup    Writes nitro-router's native settings from app.json: the base classes, the linking
           URL schemes, associated domains and intent filters, and the splash. Commit the result.
  doctor   Reports where the native files differ from app.json's nitro-router/plugin options.
  splash   Writes only the native launch layer from app.json's splash option.`;

function report(command: string, root: string, written: readonly string[]) {
  console.log(
    written.length === 0
      ? `nitro-router ${command}: native files are up to date.`
      : `nitro-router ${command}: wrote\n${written.map((path) => `  ${relative(root, path)}`).join("\n")}`,
  );
}

function pluginOptions(root: string) {
  const entry = readPluginEntry(root);
  if (entry === undefined) throw new Error(`app.json has no "nitro-router/plugin" entry in bundler.plugins.`);
  return parseOptions(entry);
}

function main(argv: readonly string[]) {
  const [command] = argv;
  const root = process.cwd();
  if (command === "splash") {
    report(command, root, applySplash(planSplash(root, readSplashOptions(root))));
    return 0;
  }
  if (command === "setup") {
    const options = pluginOptions(root);
    const plan = planLinking(root, options.linking ?? {});
    const written = applySplash(plan.outputs);
    if (options.splash !== undefined) written.push(...applySplash(planSplash(root, options.splash)));
    report(command, root, written);
    for (const note of plan.notes) console.log(`  todo: ${note}`);
    return 0;
  }
  if (command === "doctor") {
    const problems = doctorLinking(root, pluginOptions(root).linking ?? {});
    console.log(
      problems.length === 0
        ? "nitro-router doctor: the native files match app.json."
        : `nitro-router doctor: run nitro-router setup to fix\n${problems.map((line) => `  ${line}`).join("\n")}`,
    );
    return problems.length === 0 ? 0 : 1;
  }
  console.log(usage);
  return command === undefined || command === "--help" ? 0 : 1;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  console.error(`nitro-router: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
