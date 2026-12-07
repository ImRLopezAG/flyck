import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { basePackages, createStarterApp } from "./minimal-app-check";
import { readTarball, repoRoot, run, verifyManifest, type PackedPackage } from "./pack-all";

const tursoVersion = "0.8.4";

/** Throws unless `sdk` is the unpatched npm release: no `setHttpImpl`, which only our patch adds. */
export function assertStockTurso(sdk: string) {
  const { version } = JSON.parse(readFileSync(join(sdk, "package.json"), "utf8")) as { version: string };
  if (version !== tursoVersion) throw new Error(`Expected Turso ${tursoVersion}, found ${version}.`);
  const io = readFileSync(join(sdk, "lib/module/internal/ioProcessor.js"), "utf8");
  if (io.includes("setHttpImpl")) throw new Error("Turso SDK is patched: its IO processor exports setHttpImpl.");
}

const app = `import { open } from "@flyck/db";

/** Opens a local database and round-trips one row; no URL, so no sync and no HTTP hook. */
export async function openLocal(): Promise<number> {
  const db = await open({ path: "stock.db" });
  await db.exec("CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY, body TEXT NOT NULL)");
  await db.run("INSERT INTO notes (body) VALUES (?)", "hello");
  const rows = await db.query<{ count: number }>("SELECT count(*) AS count FROM notes");
  return rows[0]?.count ?? 0;
}
`;

/**
 * Installs the packed `@flyck/db` into a starter app with stock Turso from npm and no patches,
 * then type-checks and bundles an app that opens a local database. Optionally builds it.
 */
export function stockTursoCheck(
  options: { packs?: string; platforms?: string[]; device?: string; lock?: string } = {},
) {
  const packs = options.packs ?? join(repoRoot, "dist/packs");
  const packages = JSON.parse(readFileSync(join(packs, "manifest.json"), "utf8")) as PackedPackage[];
  const versions = new Map(packages.map(({ name, version }) => [name, version]));
  for (const { tarball } of packages) verifyManifest(readTarball(tarball).manifest, versions);
  const root = mkdtempSync(join(tmpdir(), "flyck-stock-turso-"));
  const appDir = join(root, "StockTursoApp");
  try {
    const db = readTarball(packages.find(({ name }) => name === "@flyck/db")!.tarball).manifest as {
      peerDependencies: Record<string, string>;
    };
    createStarterApp(packages, root, appDir, new Set([...basePackages, "@flyck/db"]), {
      "nitro-core": db.peerDependencies["nitro-core"]!,
      "nitro-networking": db.peerDependencies["nitro-networking"]!,
    });
    run("bun", ["install"], appDir);
    const lock = readFileSync(join(appDir, "bun.lock"), "utf8");
    if (/patches\/|patchedDependencies/.test(lock)) throw new Error("Stock Turso app installed a patch.");
    if (existsSync(join(appDir, "patches"))) throw new Error("Stock Turso app must have no patches directory.");
    assertStockTurso(join(appDir, "node_modules/@tursodatabase/sync-react-native"));
    run("node", ["node_modules/@flyck/db/scripts/prepare-native.mjs"], appDir);
    writeFileSync(join(appDir, "src/db.ts"), app);
    writeFileSync(
      join(appDir, "src/index.tsx"),
      'import "flyck/entry";\nimport { openLocal } from "./db";\n\nvoid openLocal();\n',
    );
    run("bunx", ["flyck", "setup"], appDir);
    run("bunx", ["nitro-ui", "prepare"], appDir);
    mkdirSync(join(root, "out"));
    for (const platform of ["ios", "android"]) {
      run("bunx", ["nitro-ui", "bundle", "--platform", platform, "--output", join(root, `out/${platform}.js`)], appDir);
      const bundle = readFileSync(join(root, `out/${platform}.js`), "utf8");
      if (!bundle.includes("stock.db")) throw new Error(`The ${platform} bundle left out the database code.`);
    }
    // Bundling generates the route tree the type check reads.
    run("bunx", ["tsc", "--noEmit"], appDir);
    console.log(`Stock Turso ${tursoVersion}: @flyck/db installed, type-checked and bundled with no patches.`);
    for (const platform of options.platforms ?? []) {
      if (platform !== "ios" && platform !== "android") throw new Error(`Unknown platform ${platform}.`);
      const args = ["nitro-ui", platform, "--build-only"];
      if (platform === "ios" && options.device) args.push("--device", options.device);
      if (options.lock) run(options.lock, ["bunx", ...args], appDir);
      else run("bunx", args, appDir);
      console.log(`Stock Turso app ${platform}: build-only passed.`);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const value = (name: string) => {
    const index = process.argv.indexOf(name);
    if (index === -1) return undefined;
    const result = process.argv[index + 1];
    if (!result || result.startsWith("--")) throw new Error(`${name} needs a value.`);
    return result;
  };
  stockTursoCheck({
    packs: value("--packs") ?? join(repoRoot, "dist/packs"),
    platforms: value("--platform")?.split(",") ?? [],
    ...(value("--device") ? { device: value("--device")! } : {}),
    ...(value("--lock") ? { lock: value("--lock")! } : {}),
  });
}
