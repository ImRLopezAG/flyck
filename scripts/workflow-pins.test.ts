import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";
import { repoRoot } from "./pack-all";

const workflows = join(repoRoot, ".github", "workflows");

export function unpinnedActions(source: string): string[] {
  return source
    .split("\n")
    .map((line) => /^\s*-?\s*uses:\s*(\S+)/.exec(line)?.[1])
    .filter(
      (target): target is string => !!target && !target.startsWith("./") && !/^[^@\s]+@[0-9a-f]{40}$/.test(target),
    );
}

test("every workflow action is pinned to a full commit SHA", () => {
  const files = readdirSync(workflows).filter((file) => /\.ya?ml$/.test(file));
  expect(files.length).toBeGreaterThan(0);
  for (const file of files) expect(unpinnedActions(readFileSync(join(workflows, file), "utf8")), file).toEqual([]);
});

test("the pin check rejects tags, branches and short SHAs, and exempts local actions", () => {
  expect(unpinnedActions("  - uses: actions/checkout@v4\n")).toEqual(["actions/checkout@v4"]);
  expect(unpinnedActions("  - uses: a/b@main\n")).toEqual(["a/b@main"]);
  expect(unpinnedActions("  - uses: a/b@11d5960\n")).toEqual(["a/b@11d5960"]);
  expect(unpinnedActions(`  - uses: a/b@${"a".repeat(40)} # v1\n`)).toEqual([]);
  expect(unpinnedActions("  - uses: ./\n  - uses: ./.github/actions/x\n")).toEqual([]);
});
