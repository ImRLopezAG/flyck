import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { rolldown } from "rolldown";
import { afterEach, beforeEach, expect, test } from "vite-plus/test";
import envPlugin from "./index";

const app = join(import.meta.dirname, "__fixtures__/app/");
let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "flyck-env-"));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
  delete process.env.NITRO_PUBLIC_API_URL;
});

function write(name: string, contents: string): void {
  writeFileSync(join(root, name), contents);
}

async function build(platform: "ios" | "android" | undefined = "ios"): Promise<string> {
  const plugin = envPlugin({ root, platform, mode: "production" }, { schema: join(app, "env.ts") });
  const bundle = await rolldown({
    input: join(app, "main.ts"),
    plugins: [plugin],
    external: ["zod"],
    logLevel: "silent",
  });
  try {
    const { output } = await bundle.generate({ format: "esm", minify: true });
    return output[0].code;
  } finally {
    await bundle.close();
  }
}

test("a built bundle contains the literal value and no env file or runtime lookup", async () => {
  write(".env", "NITRO_PUBLIC_API_URL=https://api.example\nSECRET_KEY=hunter2\n");
  const code = await build();
  expect(code).toMatch(/["'`]https:\/\/api\.example["'`]/);
  expect(code).not.toContain(".env");
  expect(code).not.toContain("process.env");
  expect(code).not.toContain("import.meta");
  expect(code).not.toContain("NITRO_PUBLIC_API_URL");
});

test("an unprefixed variable in .env never appears in the bundle output", async () => {
  write(".env", "NITRO_PUBLIC_API_URL=https://api.example\nSECRET_KEY=hunter2\n");
  const code = await build();
  expect(code).not.toContain("hunter2");
  expect(code).not.toContain("SECRET_KEY");
});

test("a branch on a false literal is removed", async () => {
  write(".env", "NITRO_PUBLIC_API_URL=https://api.example\nNITRO_PUBLIC_DEBUG=false\n");
  expect(await build()).not.toContain("debug-branch");
  write(".env.local", "NITRO_PUBLIC_DEBUG=true\n");
  expect(await build()).toContain("debug-branch");
});

test(".env.android overrides .env only in an Android build", async () => {
  write(".env", "NITRO_PUBLIC_API_URL=http://localhost:3000\n");
  write(".env.android", "NITRO_PUBLIC_API_URL=http://10.0.2.2:3000\n");
  expect(await build("android")).toContain("http://10.0.2.2:3000");
  expect(await build("ios")).toContain("http://localhost:3000");
});

test("a process variable overrides every file value", async () => {
  write(".env", "NITRO_PUBLIC_API_URL=https://file.example\n");
  process.env.NITRO_PUBLIC_API_URL = "https://process.example";
  const code = await build();
  expect(code).toContain("https://process.example");
  expect(code).not.toContain("https://file.example");
});

test("a missing required variable fails the build, naming the variable", async () => {
  await expect(build()).rejects.toThrow(/NITRO_PUBLIC_API_URL/);
});

test("an invalid URL fails the build with the validator's message", async () => {
  write(".env", "NITRO_PUBLIC_API_URL=not a url\n");
  await expect(build()).rejects.toThrow(/NITRO_PUBLIC_API_URL: Invalid URL/);
});

test("watching includes .env.local even when that file does not exist yet", async () => {
  write(".env", "NITRO_PUBLIC_API_URL=https://api.example\n");
  const watched: string[] = [];
  const plugin = envPlugin({ root, platform: "ios", mode: "development" }, { schema: join(app, "env.ts") });
  const buildStart = plugin.buildStart as (this: { addWatchFile(id: string): void }) => Promise<void>;
  await buildStart.call({ addWatchFile: (id) => watched.push(id) });
  expect(watched).toContain(join(root, ".env.local"));
  expect(watched).toContain(join(root, ".env.development.local"));
  expect(watched).toContain(join(root, ".env.ios.local"));
});

test("editing an env file during watch reloads the values the schema module inlines", async () => {
  write(".env", "NITRO_PUBLIC_API_URL=https://before.example\n");
  const plugin = envPlugin({ root, platform: "ios", mode: "development" }, { schema: join(app, "env.ts") });
  const context = { addWatchFile() {} };
  await (plugin.buildStart as unknown as (this: typeof context) => Promise<void>).call(context);
  const load = plugin.load as unknown as (this: typeof context, id: string) => string | null;
  expect(load.call(context, join(app, "env.ts"))).toContain("https://before.example");
  write(".env", "NITRO_PUBLIC_API_URL=https://after.example\n");
  await (plugin.watchChange as unknown as (id: string) => Promise<void>)(join(root, ".env"));
  expect(load.call(context, join(app, "env.ts"))).toContain("https://after.example");
});

test("rejects options that are not an object with string fields", () => {
  expect(() => envPlugin({ root, platform: "ios", mode: "development" }, { prefix: 1 })).toThrow(/prefix/);
});

test("rejects unknown option keys such as a mistyped prefix", () => {
  expect(() => envPlugin({ root, platform: "ios", mode: "development" }, { prefx: "APP_" })).toThrow(/no option prefx/);
});

test("iOS and Android bundles built at the same time both get their values", async () => {
  write(".env", "NITRO_PUBLIC_API_URL=https://api.example\n");
  const codes = await Promise.all([build("ios"), build("android"), build("ios"), build("android")]);
  for (const code of codes) expect(code).toMatch(/["'`]https:\/\/api\.example["'`]/);
});
