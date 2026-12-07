import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parsePlist, writePlist } from "../cli-kit/plist";
import { iosAppFolder } from "../cli-kit/paths";
import type { DiscoveredModule, SetupStep } from "./discover";
import type { SetupOptions } from "./entries";
import { knownOwnedBlocks, OWNED_BLOCKS, withoutBlocks } from "./owned";
import { runSetup } from "./setup";

const fixture = join(import.meta.dirname, "__fixtures__/template");
const MANIFEST = "android/app/src/main/AndroidManifest.xml";
let root: string;
// The steps under test read no options.
const options = {} as SetupOptions;
const read = (path: string) => readFileSync(join(root, path), "utf8");
const plistPath = () => join(iosAppFolder(root), "Info.plist");
const identifiers = () =>
  (parsePlist(readFileSync(plistPath(), "utf8")) as Record<string, unknown>).BGTaskSchedulerPermittedIdentifiers;
const install = (...names: string[]) =>
  writeFileSync(
    join(root, "package.json"),
    JSON.stringify({ name: "app", dependencies: Object.fromEntries(names.map((name) => [name, "1.0.0"])) }),
  );

/** A setup step writing `name`'s manifest blocks the way the real package does: after `<application>` opens. */
function blockWriter(name: string): SetupStep {
  return {
    name,
    run: (root) => {
      const path = join(root, MANIFEST);
      let text = readFileSync(path, "utf8");
      for (const entry of knownOwnedBlocks(root)[name]!) {
        if (entry.kind === "block" && !text.includes(entry.start)) {
          text = text.replace(
            /(<application\b[^>]*>\n)/,
            `$1    ${entry.start}\n    <!-- ${name} -->\n    ${entry.end}\n`,
          );
        }
        if (entry.kind === "plist-prefix") {
          const plist = parsePlist(readFileSync(plistPath(), "utf8")) as Record<string, never>;
          writeFileSync(
            plistPath(),
            writePlist({ ...plist, [entry.key]: ["com.app.own", `${entry.prefix}sync`] } as never),
          );
        }
      }
      writeFileSync(path, text);
      return { written: [], notes: [] };
    },
  };
}
const module = (name: string): DiscoveredModule => ({
  name,
  module: { setup: [blockWriter(name)], generated: (root) => knownOwnedBlocks(root)[name] ?? [] },
});

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-owned-"));
  cpSync(fixture, root, { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe("flyck setup: blocks of uninstalled packages", () => {
  it.each([
    ["@flyck/share", "@flyck/tasks"],
    ["@flyck/tasks", "@flyck/share"],
  ])("removes %s's blocks once it is uninstalled and keeps %s's", (removed, kept) => {
    install(removed, kept);
    runSetup(root, options, [module("@flyck/share"), module("@flyck/tasks")]);
    expect(read(MANIFEST)).toContain(`<!-- ${removed} -->`);
    expect(JSON.parse(read(OWNED_BLOCKS)).packages).toHaveProperty([removed]);

    install(kept);
    runSetup(root, options, [module(kept)]);
    expect(read(MANIFEST)).not.toContain(`<!-- ${removed} -->`);
    expect(read(MANIFEST)).toContain(`<!-- ${kept} -->`);
    for (const entry of knownOwnedBlocks(root)[removed]!) {
      if (entry.kind === "block") expect(read(MANIFEST)).not.toContain(entry.start);
    }
    if (removed === "@flyck/tasks") expect(identifiers()).toEqual(["com.app.own"]);
    else expect(identifiers()).toEqual(["com.app.own", "dev.flyck.task.sync"]);
    expect(Object.keys(JSON.parse(read(OWNED_BLOCKS)).packages)).toEqual([kept]);

    const manifest = read(MANIFEST);
    const plist = readFileSync(plistPath(), "utf8");
    expect(runSetup(root, options, [module(kept)]).written).toEqual([]);
    expect(read(MANIFEST)).toBe(manifest);
    expect(readFileSync(plistPath(), "utf8")).toBe(plist);
  });

  it("cleans up an app set up before the record existed", () => {
    install("@flyck/share", "@flyck/tasks");
    runSetup(root, options, [module("@flyck/share"), module("@flyck/tasks")]);
    rmSync(join(root, OWNED_BLOCKS));
    install("@flyck/tasks");
    runSetup(root, options, [module("@flyck/tasks")]);
    expect(read(MANIFEST)).not.toContain("<!-- @flyck/share -->");
    expect(read(MANIFEST)).toContain("<!-- @flyck/tasks -->");
  });

  it("never touches blocks setup did not write, or anything without the app's package.json", () => {
    const own = "<!-- my block -->\n<!-- flyck share: hand-written, no end marker -->\n";
    writeFileSync(join(root, MANIFEST), read(MANIFEST).replace("</application>", `${own}</application>`));
    const before = read(MANIFEST);
    runSetup(root, options, []);
    expect(read(MANIFEST)).toBe(before);
    install();
    runSetup(root, options, []);
    expect(read(MANIFEST)).toBe(before);
    expect(existsSync(join(root, OWNED_BLOCKS))).toBe(false);
  });

  it("refuses a recorded file outside the app", () => {
    install();
    const record = { packages: { "@flyck/gone": [{ kind: "block", file: "../outside.xml", start: "a", end: "b" }] } };
    mkdirSync(join(root, ".flyck"));
    writeFileSync(join(root, OWNED_BLOCKS), JSON.stringify(record));
    expect(() => runSetup(root, options, [])).toThrow("outside the app folder");
  });
});

it("removes every marked block and keeps an unterminated one", () => {
  expect(
    withoutBlocks("a\n  <!-- s -->\n  x\n  <!-- e -->\nb\n<!-- s -->\ny\n<!-- e -->\n", "<!-- s -->", "<!-- e -->"),
  ).toBe("a\nb\n");
  expect(withoutBlocks("a\n<!-- s -->\nb\n", "<!-- s -->", "<!-- e -->")).toBe("a\n<!-- s -->\nb\n");
});
