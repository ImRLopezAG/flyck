import { resolve } from "node:path";
import { describe, expect, test } from "vite-plus/test";
import { renderCompatibility } from "./gen-compat";
import { lintDocs, readWorkspacePackages } from "./lintDocs";
import { readFileSync } from "node:fs";

const docsRoot = resolve(import.meta.dirname, "..");
const packages = readWorkspacePackages(resolve(docsRoot, "../../packages"));

describe("docs lint", () => {
  test("reads every package of the workspace", () => {
    for (const name of ["flyck", "@flyck/ui", "@flyck/purchases", "@flyck/testing", "create-flyck"]) {
      expect(packages.has(name)).toBe(true);
    }
  });

  test("the docs pass: every install snippet and import names something the workspace has", () => {
    expect(lintDocs(resolve(docsRoot, "content/docs"), packages)).toEqual([]);
  });

  test("a deliberately wrong snippet fails", () => {
    const messages = lintDocs(resolve(import.meta.dirname, "__fixtures__/wrong"), packages).map(
      (problem) => `${problem.line}: ${problem.message}`,
    );
    expect(messages).toEqual([
      "7: install snippet names @flyck/nonexistent, which is not in the workspace.",
      "8: `flyck add devtools`: @flyck/devtools is a devDependency and `flyck add` writes only dependencies, so add it with `bun add -d @flyck/devtools`.",
      "9: `flyck add testing`: @flyck/testing is a devDependency and `flyck add` writes only dependencies, so add it with `bun add -d @flyck/testing`.",
      "11: `flyck add telepathy` names @flyck/telepathy, which is not in the workspace.",
      '15: "flyck/purchases" is not an export of flyck. Features moved to their @flyck/* package.',
      '16: "@flyck/ui/nowhere" is not an export of @flyck/ui.',
      // Dist-tags are stripped like versions: real packages pass, unknown ones still fail.
      "20: install snippet names @flyck/ghost, which is not in the workspace.",
      // Line 24, `flyck add widget score`, names a generator and an app widget, not packages: no problem.
    ]);
  });

  test("a generated reference page's signatures may hold values that look like specifiers", () => {
    const messages = lintDocs(resolve(import.meta.dirname, "__fixtures__/generated"), packages).map(
      (problem) => `${problem.line}: ${problem.message}`,
    );
    expect(messages).toEqual([
      '12: "flyck/purchases" is not an export of flyck. Features moved to their @flyck/* package.',
    ]);
  });

  test("the compatibility page matches the capability table", () => {
    const page = readFileSync(resolve(docsRoot, "content/docs/(framework)/guides/nitro-ui-compatibility.mdx"), "utf8");
    expect(page).toBe(renderCompatibility());
  });
});
