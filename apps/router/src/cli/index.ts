#!/usr/bin/env node
import { relative } from "node:path";
import { applySplash, planSplash, readSplashOptions } from "./splash";

const usage = `Usage: nitro-router <command>

Commands:
  splash   Writes the native launch layer from app.json's splash option. Commit the result.`;

function main(argv: readonly string[]) {
  const [command] = argv;
  const root = process.cwd();
  if (command === "splash") {
    const written = applySplash(planSplash(root, readSplashOptions(root)));
    console.log(
      written.length === 0
        ? "nitro-router splash: native files are up to date."
        : `nitro-router splash: wrote\n${written.map((path) => `  ${relative(root, path)}`).join("\n")}`,
    );
    return 0;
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
