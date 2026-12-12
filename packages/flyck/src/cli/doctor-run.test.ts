import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { Fixture, fakeExec } from "../../test/doctorFixture";
import { check, exitCode, formatChecks, jsonChecks } from "./doctor-report";
import { doctor, parseDoctorArgs } from "./doctor-run";
import type { SetupOptions } from "./entries";

const fixtures: Fixture[] = [];
afterEach(() => {
  for (const fixture of fixtures.splice(0)) fixture.remove();
  vi.restoreAllMocks();
});

describe("doctor report", () => {
  const checks = [
    check("toolchain.jdk", "toolchain", "pass", "JDK 17."),
    check("native.stale", "native build", "fail", "Native build is stale.", "bunx flyck prepare"),
    check("versions.capabilities", "versions", "warn", "Nitro UI lacks 2 features:", undefined, ["a", "b"]),
  ];

  it("prints one line per check, grouped, with fixes and details under them", () => {
    expect(formatChecks(checks)).toBe(
      [
        "flyck doctor",
        "",
        "Toolchain",
        "  pass  JDK 17.",
        "",
        "Native build",
        "  fail  Native build is stale.",
        "        fix: bunx flyck prepare",
        "",
        "Versions",
        "  warn  Nitro UI lacks 2 features:",
        "          a",
        "          b",
        "",
        "1 failed: 1 passed, 1 warned.",
      ].join("\n"),
    );
  });

  it("prints JSON for CI and exits 1 exactly when a check fails", () => {
    const report = JSON.parse(jsonChecks(checks));
    expect(report).toMatchObject({ ok: false, summary: { pass: 1, warn: 1, fail: 1, skip: 0 } });
    expect(report.checks[1]).toEqual({
      id: "native.stale",
      group: "native build",
      status: "fail",
      message: "Native build is stale.",
      fix: "bunx flyck prepare",
    });
    expect(exitCode(checks)).toBe(1);
    expect(exitCode(checks.filter((entry) => entry.status !== "fail"))).toBe(0);
  });
});

describe("parseDoctorArgs", () => {
  it("reads --json, --platform and --skip-toolchain", () => {
    expect(parseDoctorArgs([])).toEqual({ json: false, platforms: ["ios", "android"], toolchain: true });
    expect(parseDoctorArgs(["--json", "--platform", "android", "--skip-toolchain"])).toEqual({
      json: true,
      platforms: ["android"],
      toolchain: false,
    });
    expect(() => parseDoctorArgs(["--platform", "web"])).toThrow(/--platform takes ios or android/);
    expect(() => parseDoctorArgs(["--fix"])).toThrow(/unknown argument "--fix"/);
  });
});

describe("doctor", () => {
  it("prints only JSON with --json, captures package warnings and fails a stale native build", async () => {
    const fixture = new Fixture();
    fixtures.push(fixture);
    fixture.json("package.json", {
      name: "app",
      packageManager: "bun@1.4.4",
      dependencies: { flyck: "1.0.0", "@flyck/ui": "1.0.0", "@flyck/style": "1.0.0", "@flyck/list": "1.0.0" },
    });
    fixture.json("app.json", { name: "App", bundler: { plugins: ["flyck/plugin"] } });
    fixture.folder("public");
    for (const name of ["flyck", "@flyck/ui", "@flyck/style", "@flyck/list"]) fixture.pkg(name, "1.0.0");
    fixture.json("node_modules/@flyck/list/nitro.json", { environment: "bare" });
    fixture.json(".nitro/android/packages.json", { modules: [] });
    const printed: string[] = [];
    vi.spyOn(console, "log").mockImplementation((line: unknown) => void printed.push(String(line)));
    const warns = {
      name: "@flyck/example",
      module: {
        doctor: [
          () => {
            console.log("flyck doctor: warning: something to look at");
            return [];
          },
        ],
      },
    };
    const code = await doctor(fixture.root, ["--json", "--platform", "android"], [warns], () => ({}) as SetupOptions, {
      exec: fakeExec({ "bun --version": { stdout: "1.4.4" }, "node --version": { stdout: "v24.0.0" } }),
      env: {},
      os: "linux",
      home: fixture.path("home"),
    });
    expect(code).toBe(1);
    expect(printed).toHaveLength(1);
    const report = JSON.parse(printed[0]!) as {
      ok: boolean;
      checks: { id: string; status: string; message: string }[];
    };
    expect(report.ok).toBe(false);
    expect(report.checks.find((entry) => entry.id === "native.stale")).toMatchObject({ status: "fail" });
    expect(report.checks.find((entry) => entry.id === "files.warning")).toMatchObject({
      status: "warn",
      message: "something to look at",
    });
    expect(report.checks.find((entry) => entry.id === "toolchain.android-sdk")).toMatchObject({ status: "fail" });
  });
});
