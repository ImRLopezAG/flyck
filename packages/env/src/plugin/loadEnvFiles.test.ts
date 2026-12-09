import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vite-plus/test";
import { envFileNames, loadEnv, loadEnvFiles, parseEnv } from "./loadEnvFiles";

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-env-"));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function write(name: string, contents: string): void {
  writeFileSync(join(root, name), contents);
}

const base = { mode: "development", platform: undefined, prefix: "NITRO_PUBLIC_", processEnv: {} } as const;

test(".env.local overrides .env", () => {
  write(".env", "NITRO_PUBLIC_API_URL=https://env.example\n");
  write(".env.local", "NITRO_PUBLIC_API_URL=https://local.example\n");
  expect(loadEnvFiles({ ...base, root }).NITRO_PUBLIC_API_URL).toBe("https://local.example");
});

test("mode files override .env.local, and their .local variant overrides them", () => {
  write(".env.local", "NITRO_PUBLIC_A=local\nNITRO_PUBLIC_B=local\n");
  write(".env.production", "NITRO_PUBLIC_A=production\nNITRO_PUBLIC_B=production\n");
  write(".env.production.local", "NITRO_PUBLIC_B=production-local\n");
  const values = loadEnvFiles({ ...base, root, mode: "production" });
  expect(values).toEqual({ NITRO_PUBLIC_A: "production", NITRO_PUBLIC_B: "production-local" });
});

test(".env.android overrides .env only in an Android build", () => {
  write(".env", "NITRO_PUBLIC_API_URL=http://localhost:3000\n");
  write(".env.android", "NITRO_PUBLIC_API_URL=http://10.0.2.2:3000\n");
  expect(loadEnvFiles({ ...base, root, platform: "android" }).NITRO_PUBLIC_API_URL).toBe("http://10.0.2.2:3000");
  expect(loadEnvFiles({ ...base, root, platform: "ios" }).NITRO_PUBLIC_API_URL).toBe("http://localhost:3000");
  expect(loadEnvFiles({ ...base, root }).NITRO_PUBLIC_API_URL).toBe("http://localhost:3000");
});

test("a process variable overrides every file value", () => {
  write(".env", "NITRO_PUBLIC_API_URL=https://env.example\n");
  write(".env.ios.local", "NITRO_PUBLIC_API_URL=https://ios-local.example\n");
  const processEnv = { NITRO_PUBLIC_API_URL: "https://process.example", HOME: "/home/me" };
  const values = loadEnvFiles({ ...base, root, platform: "ios", processEnv });
  expect(values).toEqual({ NITRO_PUBLIC_API_URL: "https://process.example" });
});

test("a process value wins even when it equals a lower file's value", () => {
  write(".env", "NITRO_PUBLIC_API_URL=https://env.example\n");
  write(".env.ios", "NITRO_PUBLIC_API_URL=https://ios.example\n");
  const processEnv = { NITRO_PUBLIC_API_URL: "https://env.example" };
  const { values, sources } = loadEnv({ ...base, root, platform: "ios", processEnv });
  expect(values).toEqual({ NITRO_PUBLIC_API_URL: "https://env.example" });
  expect(sources).toEqual({ NITRO_PUBLIC_API_URL: "process" });
});

test("unprefixed variables are dropped", () => {
  write(".env", "SECRET_KEY=hunter2\nNITRO_PUBLIC_API_URL=https://env.example\n");
  expect(loadEnvFiles({ ...base, root })).toEqual({ NITRO_PUBLIC_API_URL: "https://env.example" });
});

test("parses comments, export, quotes and escaped newlines", () => {
  write(
    ".env",
    [
      "# comment",
      "export NITRO_PUBLIC_A=plain # trailing",
      "NITRO_PUBLIC_B='single # kept'",
      'NITRO_PUBLIC_C="line\\nbreak"',
      "NITRO_PUBLIC_D = spaced ",
      "",
    ].join("\n"),
  );
  expect(loadEnvFiles({ ...base, root })).toEqual({
    NITRO_PUBLIC_A: "plain",
    NITRO_PUBLIC_B: "single # kept",
    NITRO_PUBLIC_C: "line\nbreak",
    NITRO_PUBLIC_D: "spaced",
  });
});

test("candidate files include ones that do not exist yet, in precedence order", () => {
  expect(envFileNames("development", "ios")).toEqual([
    ".env",
    ".env.local",
    ".env.development",
    ".env.development.local",
    ".env.ios",
    ".env.ios.local",
  ]);
  expect(envFileNames("production", undefined)).toEqual([
    ".env",
    ".env.local",
    ".env.production",
    ".env.production.local",
  ]);
});

test("an empty value does not swallow the next line", () => {
  expect(parseEnv("NITRO_PUBLIC_FOO=\nSECRET_KEY=abc\n")).toEqual({ NITRO_PUBLIC_FOO: "", SECRET_KEY: "abc" });
  expect(parseEnv("A=\n\nB=2\n")).toEqual({ A: "", B: "2" });
});
