import { readFile, readdir } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(process.argv[2] ?? fileURLToPath(new URL("../src", import.meta.url)));
const core = new Set([
  "a11y",
  "entry",
  "extensions",
  "history",
  "linking",
  "middleware",
  "native",
  "navigation",
  "restore",
  "router",
  "screen",
  "slots",
  "state",
  "store",
  "toast",
  "window",
]);
const features = new Set([
  "env",
  "style",
  "forms",
  "activity",
  "auth",
  "db",
  "devtools",
  "flags",
  "form",
  "i18n",
  "notifications",
  "permissions",
  "purchases",
  "share",
  // splash/ is flyck's static splash; the @flyck/splash package adds only the intro video.
  "spotlight",
  "tasks",
  "telemetry",
  "theme",
  "ui",
]);
const transpilers = { ts: new Bun.Transpiler({ loader: "ts" }), tsx: new Bun.Transpiler({ loader: "tsx" }) };
async function* files(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) yield* files(path);
    else if (/\.tsx?$/.test(path) && !/\.(?:test|d)\.tsx?$/.test(path)) yield path;
  }
}
/**
 * The one file allowed to import features: the temporary in-tree registration list. Each feature's
 * extraction into its own package removes its line there, and the last one removes the file and
 * this exemption.
 */
const temporaryInTreeRegistrations = "extensions/in-tree.ts";
const violations = [];
for await (const file of files(root)) {
  const name = relative(root, file);
  if (!(core.has(name.split("/")[0]) || (!name.includes("/") && name !== "env.ts"))) continue;
  if (name === temporaryInTreeRegistrations) continue;
  const source = await readFile(file, "utf8");
  const imports = transpilers[file.endsWith(".tsx") ? "tsx" : "ts"].scanImports(source);
  for (const imported of imports) {
    const target = imported.path.startsWith(".")
      ? relative(root, resolve(dirname(file), imported.path))
      : imported.path;
    if (
      !features.has(target.split("/")[0]) &&
      !target.startsWith("@flyck/") &&
      !(target.startsWith("flyck/") && features.has(target.split("/")[1]))
    )
      continue;
    const edge = `${name} -> ${target}`;
    violations.push(edge);
  }
}
if (violations.length > 0) {
  console.error(`Core imports feature code:\n${violations.join("\n")}`);
  process.exitCode = 1;
} else console.log("Import graph: no unapproved core-to-feature runtime edges.");
