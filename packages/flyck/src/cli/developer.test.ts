import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vite-plus/test";

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-dev-"));
  writeFileSync(join(root, "package.json"), '{"name":"app","version":"1.0.0"}');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

function execute(...args: string[]) {
  const result = spawnSync("bun", [join(import.meta.dirname, "index.ts"), ...args, "--json"], {
    cwd: root,
    encoding: "utf8",
  });
  expect(result.stderr).toBe("");
  return { code: result.status, data: JSON.parse(result.stdout) };
}
function install() {
  const folder = join(root, "node_modules/nitro-ui-cli");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "package.json"), '{"bin":{"nitro-ui":"fake.js"}}');
  writeFileSync(
    join(folder, "fake.js"),
    `
 import { appendFileSync,writeFileSync } from "node:fs";
 const args=process.argv.slice(2);
 appendFileSync("calls",args.join(" ")+"\\n");
 console.log("tool output");
 if(args.includes("broken")){ console.error("unavailable target");process.exit(4); }
 if(args[0]==="bundle" && args.includes("--release")) writeFileSync(args[args.indexOf("--output")+1],"HBC");
 `,
  );
}
test("dispatches bundle commands with local Nitro UI and produces real host profiles", () => {
  install();
  const benchmark = execute("benchmark");
  expect(benchmark.code).toBe(0);
  expect(benchmark.data.durationsMs).toHaveLength(3);
  expect(execute("optimize", "--platform", "android").data.bytes).toBe(3);
  const profile = execute("profile");
  expect(profile.code).toBe(0);
  expect(existsSync(profile.data.profile)).toBe(true);
  expect(readFileSync(join(root, "calls"), "utf8")).toContain("bundle --release --platform android");
});
test("tests named devices in order and surfaces child failures", () => {
  install();
  expect(execute("test", "--platform", "ios", "--devices", "A,B").code).toBe(0);
  expect(readFileSync(join(root, "calls"), "utf8")).toBe(
    "test --platform ios --device A\ntest --platform ios --device B\n",
  );
  const failure = execute("test", "--platform", "android", "--devices", "broken");
  expect(failure.code).toBe(1);
  expect(failure.data.error).toContain("nitro-ui test failed (4)");
  expect(failure.data.error).not.toContain("unavailable target");
  expect(failure.data.error).not.toContain("broken");
});
test("validates before creating output or starting tools", () => {
  expect(execute("profile").data.error).toContain("Install nitro-ui-cli");
  install();
  for (const args of [
    ["benchmark", "--runs", "0"],
    ["optimize", "--platform", "web"],
    ["profile", "--runs", "2"],
    ["test", "--devices", "A,", "--platform", "ios"],
    ["doctor", "--deep", "--bad"],
  ]) {
    const failure = execute(...args);
    expect(failure.code).toBe(1);
    expect(failure.data.error).toBeTruthy();
  }
  expect(existsSync(join(root, "dist"))).toBe(false);
  expect(existsSync(join(root, "calls"))).toBe(false);
});
test("inspects native state and checks platform-specific collisions with deep doctor", () => {
  for (const name of ["One", "Two"]) {
    const folder = join(root, "Modules", name);
    mkdirSync(folder, { recursive: true });
    writeFileSync(
      join(folder, "nitro.json"),
      JSON.stringify({ apple: { moduleName: "Shared" }, android: { cxxLibName: name } }),
    );
  }
  expect(execute("inspect").data.expected).toHaveLength(2);
  for (const platform of ["android", "ios"]) {
    const report = execute("doctor", "--deep", "--skip-toolchain", "--platform", platform);
    expect(report.data.checks).toContainEqual(
      expect.objectContaining({ id: "native.compatibility", status: platform === "ios" ? "fail" : "pass" }),
    );
  }
});
test("analyzes a local release app", () => {
  mkdirSync(join(root, "Demo.app"));
  writeFileSync(join(root, "Demo.app/main.hbc"), "HBC");
  expect(execute("analyze", "Demo.app").data.bytes).toBe(3);
});
