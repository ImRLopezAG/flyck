#!/usr/bin/env node
// telemetry-adapters — begin
import { runSourcemaps } from "./sourcemaps";
// telemetry-adapters — end
import { relative } from "node:path";
import { parseOptions } from "../plugin/options";
import { doctorLinking } from "./linking";
import { linkingWithAuth } from "../plugin/auth"; // followups
// links — begin
import { runLinks } from "./links";
import { doctorShare } from "./share";
// links — end
// notifications — begin
import { doctorNotifications } from "./notifications";
// notifications — end
// permissions — begin
import { doctorPermissions } from "./permissions";
// permissions — end
import { runSetup } from "./setup";
import { readSetupOptions } from "./entries";
// paths — begin
import { applyRoutesDirectory, doctorConventions } from "./conventions";
// paths — end
// material-colours — begin
import { doctorMaterial } from "./material";
// material-colours — end
// app-icons — begin
import { doctorIcon } from "./icon";
// app-icons — end
// i18n — begin
import { runI18n } from "./i18n";
// i18n — end
import { applySplash, planSplash, readPluginEntry, readSplashOptions } from "./splash";

const usage = `Usage: flyck <command>

Commands:
  setup [--routes <dir>]
           Writes flyck's native settings from app.json: the base classes, the linking
           URL schemes, associated domains and intent filters, static shortcuts, the splash, the app
           icon, and
           notifications from the flyck/plugin/notifications entry, and tsconfig's
           moduleSuffixes and "@/*" alias. --routes sets routesDirectory and creates the folder.
           Commit the result.
  sourcemaps upload --release NAME [--dist BUILD] [--bundle FILE] [--dsym PATH] [--symbols PATH]
           Uploads composed Hermes maps and native debug symbols with sentry-cli.
  doctor   Reports where the native files differ from app.json's flyck/plugin options.
  splash   Writes only the native launch layer from app.json's splash option.
  links    export writes the apple-app-site-association and assetlinks.json files from the route
           tree; test opens a link on the simulator and the emulator.
  i18n     extract updates the catalogs from the source; check reports drift and ICU argument
           mismatches without writing; translate --locale <target> --provider <module> fills
           empty entries through the adapter the module default-exports.`;

function report(command: string, root: string, written: readonly string[]) {
  console.log(
    written.length === 0
      ? `flyck ${command}: native files are up to date.`
      : `flyck ${command}: wrote\n${written.map((path) => `  ${relative(root, path)}`).join("\n")}`,
  );
}

function pluginOptions(root: string) {
  const entry = readPluginEntry(root);
  if (entry === undefined) throw new Error(`app.json has no "flyck/plugin" entry in bundler.plugins.`);
  return readSetupOptions(root, parseOptions(entry));
}

function main(argv: readonly string[]): number | Promise<number> {
  const [command] = argv;
  const root = process.cwd();
  // telemetry-adapters — begin
  if (command === "sourcemaps") return runSourcemaps(argv.slice(1));
  // telemetry-adapters — end
  if (command === "splash") {
    report(command, root, applySplash(root, planSplash(root, readSplashOptions(root))));
    return 0;
  }
  if (command === "setup") {
    // paths — begin
    const routesFlag = argv.indexOf("--routes");
    const routes = routesFlag === -1 ? undefined : argv[routesFlag + 1];
    if (routesFlag !== -1 && (routes === undefined || routes.startsWith("-"))) {
      console.error("flyck setup: --routes needs a folder, such as --routes app.");
      return 1;
    }
    const routesWritten = routes === undefined ? [] : applyRoutesDirectory(root, routes);
    // paths — end
    const { written, notes } = runSetup(root, pluginOptions(root));
    written.unshift(...routesWritten); // paths
    report(command, root, written);
    for (const note of notes) console.log(`  todo: ${note}`);
    return 0;
  }
  if (command === "doctor") {
    const options = pluginOptions(root);
    const problems = doctorLinking(root, linkingWithAuth(options.linking, options.auth)); // followups
    // notifications — begin
    problems.push(...doctorNotifications(root));
    // notifications — end
    // permissions — begin
    problems.push(...doctorPermissions(root));
    // permissions — end
    // links — begin
    problems.push(...doctorShare(root));
    // links — end
    // paths — begin
    for (const warning of doctorConventions(root, options)) console.log(`flyck doctor: warning: ${warning}`);
    // paths — end
    // material-colours — begin
    problems.push(...doctorMaterial(root, options));
    // material-colours — end
    // app-icons — begin
    const icon = doctorIcon(root, options.icon);
    problems.push(...icon.problems);
    for (const warning of icon.warnings) console.log(`flyck doctor: warning: ${warning}`);
    // app-icons — end
    console.log(
      problems.length === 0
        ? "flyck doctor: the native files match app.json."
        : `flyck doctor: run flyck setup to fix\n${problems.map((line) => `  ${line}`).join("\n")}`,
    );
    return problems.length === 0 ? 0 : 1;
  }
  // links — begin
  if (command === "links") return runLinks(root, argv.slice(1));
  // links — end
  // i18n — begin
  if (command === "i18n") return runI18n(root, argv.slice(1));
  // i18n — end
  console.log(usage);
  return command === undefined || command === "--help" ? 0 : 1;
}

try {
  // i18n — begin
  // `i18n` runs asynchronously; the other commands return their code at once.
  process.exitCode = await main(process.argv.slice(2));
  // i18n — end
} catch (error) {
  console.error(`flyck: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
