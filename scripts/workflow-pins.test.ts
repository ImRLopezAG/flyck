import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vite-plus/test";
import { profiles } from "./native-visual";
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

test("only pushes to main run the workspace gate, native builds and simulator", () => {
  const source = readFileSync(join(workflows, "ci.yml"), "utf8");
  const jobs = source.split("\njobs:\n")[1]!;
  const sections = jobs.split(/(?=^  [\w-]+:\s*$)/m);
  expect(sections.map((section) => section.split(":")[0]?.trim())).toEqual([
    "changes",
    "gate",
    "minimal-app",
    "native-runtime",
  ]);
  expect(sections[0]).toContain("if: github.event_name == 'pull_request'");
  expect(sections[0]).toContain("bash scripts/ci-changed.sh");
  expect(sections[0]).toContain("--ignore-scripts");
  expect(sections[0]).not.toMatch(/turbo|pack:all|test:ios|run build|check:minimal/);
  for (const section of sections.slice(1)) {
    expect(section.split("\n")[1]).toBe("    if: github.event_name == 'push' && github.ref == 'refs/heads/main'");
  }
});

test("all main-only runtime profiles check native screenshots and retain failures", () => {
  const runtime = readFileSync(join(workflows, "ci.yml"), "utf8").split("\n  native-runtime:")[1]!;
  const matrix = [...runtime.matchAll(/- platform: (\w+)\s+profile: ([\w-]+)/g)].map(([, platform, profile]) => [
    platform,
    profile,
  ]);
  expect(matrix).toEqual(
    Object.entries(profiles).flatMap(([platform, sizes]) => {
      expect(Object.keys(sizes).length).toBeGreaterThanOrEqual(2);
      return Object.keys(sizes).map((profile) => [platform, profile]);
    }),
  );
  expect(runtime).toContain('bun scripts/native-visual.ts ios "$device" ${{ matrix.profile }}');
  expect(runtime).toContain('bun scripts/native-visual.ts android "$ANDROID_SERIAL" ${{ matrix.profile }}');
  expect(runtime).toContain("name: native-visual-${{ matrix.platform }}-${{ matrix.profile }}");
  expect(runtime).toContain("path: native-visual/${{ matrix.platform }}/${{ matrix.profile }}");
  expect(runtime).toContain("adb reverse tcp:9878 tcp:9878");
  expect(runtime).toMatch(/uses: actions\/upload-artifact@.*\n +if: failure\(\)/);
});
