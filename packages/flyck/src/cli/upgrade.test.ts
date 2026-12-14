import { readFileSync, readdirSync, symlinkSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { Fixture } from "../../test/doctorFixture";
import { doctorUpgrade, upgrade } from "./upgrade";

let app: Fixture;
const original = '{ "dependencies": {"flyck":"^1.0.0","react":"19"},\r\n "devDependencies":{"@flyck/ui":"1.0.0"} }\r\n';
const read = () => readFileSync(app.path("package.json"), "utf8");
const args = ["--to", "2.0.0-alpha.1"];
beforeEach(() => {
  app = new Fixture();
  app.file("package.json", original);
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  app.remove();
});

it("previews the same sorted changes without writes", () => {
  upgrade(app.root, args);
  upgrade(app.root, [...args, "--dry-run"]);
  const calls = vi.mocked(console.log).mock.calls;
  expect(calls[0]).toEqual(calls[2]);
  expect(calls[0]?.[0]).toContain('- "flyck": "^1.0.0"\n+ "flyck": "2.0.0-alpha.1"');
  expect(calls[0]?.[0]).toContain('+ "@flyck/ui": "2.0.0-alpha.1"');
  expect(read()).toBe(original);
  expect(readdirSync(app.root)).toEqual(["package.json"]);
});

it("preserves formatting, protects the previous backup and restores exact bytes", () => {
  upgrade(app.root, [...args, "--apply"]);
  expect(read()).toBe(original.replace(/\^?1\.0\.0/g, args[1]!));
  upgrade(app.root, [...args, "--apply"]);
  expect(() => upgrade(app.root, ["--to", "3.0.0", "--apply"])).toThrow(/EEXIST/);
  upgrade(app.root, ["--rollback"]);
  expect(read()).toBe(original);
  expect(readdirSync(app.root)).toEqual(["package.json"]);
});

it("keeps user edits and backup when rollback is unsafe", () => {
  upgrade(app.root, [...args, "--apply"]);
  const edited = read() + "\n";
  app.file("package.json", edited);
  expect(() => upgrade(app.root, ["--rollback"])).toThrow(/changed/);
  expect(read()).toBe(edited);
  expect(readdirSync(app.root)).toContain(".flyck-upgrade.json");
});

it("rejects conflicting flags, invalid targets, local specs and symlinks", () => {
  for (const invalid of [
    [...args, "--apply", "--dry-run"],
    ["--to", "latest", "--apply"],
    ["--to", "--apply", "2.0.0"],
    ["--rollback", "--apply"],
  ])
    expect(() => upgrade(app.root, invalid)).toThrow(/Usage/);
  app.file("package.json", original.replace("^1.0.0", "workspace:*"));
  expect(() => upgrade(app.root, [...args, "--apply"])).toThrow(/Cannot safely/);
  symlinkSync(app.path("package.json"), app.path(".flyck-upgrade.json"));
  expect(() => upgrade(app.root, ["--rollback"])).toThrow(/regular file/);
});

it("diagnoses conflicting declarations and stale prerelease installs", () => {
  app.json("package.json", { dependencies: { flyck: args[1], "@flyck/ui": "1.0.0" } });
  app.pkg("flyck", "2.0.0-alpha.0");
  expect(doctorUpgrade(app.root)).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ status: "fail", fix: "flyck upgrade --to 2.0.0-alpha.1" }),
      expect.objectContaining({ status: "fail", message: expect.stringContaining("installed: 2.0.0-alpha.0") }),
    ]),
  );
  upgrade(app.root, [...args, "--apply"]);
  for (const name of ["flyck", "@flyck/ui"]) app.pkg(name, args[1]!);
  expect(doctorUpgrade(app.root)).toEqual([]);
});

it("allows an absent optional package but checks it when installed", () => {
  app.json("package.json", { dependencies: { flyck: "1.0.0" }, optionalDependencies: { "@flyck/camera": "1.0.0" } });
  app.pkg("flyck", "1.0.0");
  expect(doctorUpgrade(app.root)).toEqual([]);
  app.pkg("@flyck/camera", "0.9.0");
  expect(doctorUpgrade(app.root)).toEqual([expect.objectContaining({ status: "fail" })]);
});
