/**
 * Checks the docs' install snippets and import specifiers against the workspace.
 *
 * Run with: bun run lint:docs (from apps/docs). Pass a folder of .mdx files to check that folder instead.
 */
import { resolve } from "node:path";
import { lintDocs, readWorkspacePackages } from "./lintDocs";

const docsRoot = resolve(import.meta.dirname, "..");
const target = process.argv[2] === undefined ? resolve(docsRoot, "content/docs") : resolve(process.argv[2]);
const problems = lintDocs(target, readWorkspacePackages(resolve(docsRoot, "../../packages")));
for (const problem of problems) console.error(`${problem.file}:${problem.line}: ${problem.message}`);
if (problems.length > 0) {
  console.error(`\nThe docs lint found ${problems.length} problem${problems.length === 1 ? "" : "s"}.`);
  process.exit(1);
}
console.log("The docs lint passed.");
