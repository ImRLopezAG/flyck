// Builds an app's Release JS the way `nitro-ui bundle --release --static-framework-output` does and
// attributes the app bundle (`main.js`, compiled to `main.hbc`) to packages and modules.
//
//   bun scripts/bundle-composition.ts packages/examples/hello-world [--platform android] [--top 30] [--json out.json]
//
// The static framework (React and nitro-ui-*) is compiled to C and linked into the runtime library,
// so it is listed apart from main.js.
import { realpathSync } from "node:fs";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const args = process.argv.slice(2);
const value = (name: string) => {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
};
const root = resolve(
  args.find((arg) => !arg.startsWith("--") && args[args.indexOf(arg) - 1]?.startsWith("--") !== true) ?? ".",
);
const platform = (value("--platform") ?? "android") as "ios" | "android";
const top = Number(value("--top") ?? 25);

const cli = realpathSync(join(root, "node_modules/nitro-ui-cli"));
const bundler = join(realpathSync(join(cli, "..", "nitro-ui-bundler")), "src");
const { readAppConfig } = await import(join(cli, "src/appConfig.ts"));
const { buildOptions } = await import(join(bundler, "buildOptions.ts"));
const { splitStaticFramework, compilerFlags } = await Promise.all([
  import(join(bundler, "staticFramework.ts")),
  import(join(bundler, "release.ts")),
]).then(([a, b]) => ({ ...a, ...b }));
const { build } = await import(pathToFileURL(join(bundler, "..", "..", "rolldown", "dist", "index.mjs")).href);
const { hermescPath } = await import(join(bundler, "..", "..", "nitro-hermes", "src", "index.ts"));

const config = await readAppConfig(root);
const entry = resolve(root, config.entry);
const directory = await mkdtemp(join(tmpdir(), "flyck-composition-"));
const options = {
  mode: "production",
  platform,
  reactCompiler: config.reactCompiler,
  // --plugin <path>: an extra bundler plugin module, for trying a build change without editing app.json.
  appPlugins: {
    root,
    entries: [...config.bundler.plugins, ...(value("--plugin") ? [resolve(value("--plugin")!)] : [])],
  },
  ...(platform === "ios"
    ? { assetCatalog: join(directory, "assets") }
    : { androidAssetsDirectory: join(directory, "assets") }),
};

try {
  const split = await splitStaticFramework(entry, options);
  const mainJs = join(directory, "main.js");
  await writeFile(mainJs, split.app);
  const hermesc = spawnSync(hermescPath, [...compilerFlags, "-w", "-emit-binary", "-out", "main.hbc", "main.js"], {
    cwd: directory,
  });
  if (hermesc.status !== 0) throw new Error("hermesc failed");
  const hbc = (await stat(join(directory, "main.hbc"))).size;

  // Same build as splitStaticFramework, kept to read per-module rendered lengths.
  const roots = new Set<string>();
  const importers = new Map<string, string[]>();
  const frameworkPackages = /^(?:react|nitro-ui-(?:core|navigation|renderer|runtime))(?:\/|$)/;
  const input = buildOptions(entry, options);
  const result = await build({
    ...input,
    plugins: [
      // --source attributes linked workspace packages to their `src` files instead of `dist` chunks.
      ...(args.includes("--source")
        ? [
            (
              await import(
                join(dirname(fileURLToPath(import.meta.url)), "../packages/flyck/src/plugin/workspaceSource.ts")
              )
            ).workspaceSourcePlugin(root, "development"),
          ]
        : []),
      input.plugins,
      {
        name: "collect-graph",
        buildEnd(this: any) {
          for (const id of this.getModuleIds()) {
            const info = this.getModuleInfo(id);
            if (info) importers.set(id, [...info.importers, ...info.dynamicImporters]);
          }
        },
      },
      {
        name: "collect-roots",
        resolveId: {
          filter: { id: frameworkPackages },
          async handler(this: any, source: string, importer: string, opts: object) {
            const resolved = await this.resolve(source, importer, { ...opts, skipSelf: true });
            if (resolved !== null) roots.add(resolved.id);
            return resolved;
          },
        },
      },
    ],
    write: false,
    output: {
      format: "cjs",
      entryFileNames: "app.js",
      chunkFileNames: "[name]-[hash].js",
      strictExecutionOrder: true,
      dynamicImportInCjs: false,
      codeSplitting: {
        groups: [{ name: "framework", test: (id: string) => roots.has(id), includeDependenciesRecursively: true }],
      },
    },
  });

  const packageOf = (id: string) => {
    const path = id.replace(/^\0/, "");
    const nm = path.lastIndexOf(`node_modules${sep}`);
    if (nm !== -1) {
      const parts = path.slice(nm + 13).split(sep);
      return parts[0]!.startsWith("@") ? `${parts[0]}/${parts[1]}` : parts[0]!;
    }
    const packages = path.match(/[\\/]packages[\\/](?:examples[\\/])?([^\\/]+)[\\/]/);
    if (packages && !path.startsWith(root)) return packages[1] === "flyck" ? "flyck" : `@flyck/${packages[1]}`;
    if (path.startsWith(root)) return "(app)";
    return "(virtual)";
  };

  const byPackage = new Map<string, number>();
  const modules: Array<[string, number]> = [];
  let app = 0;
  let framework = 0;
  for (const chunk of result.output) {
    if (chunk.type !== "chunk") continue;
    const isFramework = chunk.name === "framework" || chunk.moduleIds.some((id: string) => roots.has(id));
    for (const [id, info] of Object.entries(chunk.modules) as Array<[string, { renderedLength: number }]>) {
      if (isFramework) {
        framework += info.renderedLength;
        continue;
      }
      app += info.renderedLength;
      const name = packageOf(id);
      byPackage.set(name, (byPackage.get(name) ?? 0) + info.renderedLength);
      modules.push([id.replace(resolve(root, "../../..") + sep, ""), info.renderedLength]);
    }
  }
  const kb = (n: number) => (n / 1024).toFixed(1).padStart(8);
  console.log(`${root}`);
  console.log(
    `main.js ${kb(split.app.length)} KB   main.hbc ${kb(hbc)} KB   framework.js ${kb(split.framework.length)} KB`,
  );
  console.log(`\nmain.js by package (rendered, before minification-free hermesc):`);
  for (const [name, size] of [...byPackage].sort((a, b) => b[1] - a[1])) console.log(`${kb(size)} KB  ${name}`);
  console.log(`\nTop ${top} modules:`);
  for (const [id, size] of modules.sort((a, b) => b[1] - a[1]).slice(0, top)) console.log(`${kb(size)} KB  ${id}`);
  // --why <substring>: the shortest importer chain from the entry to the first matching module.
  const why = value("--why");
  if (why) {
    const target = [...importers.keys()].find((id) => id.includes(why));
    if (!target) console.log(`\nNo module matches ${why}.`);
    else {
      const previous = new Map<string, string | null>([[target, null]]);
      const queue = [target];
      let found: string | undefined;
      while (queue.length > 0 && found === undefined) {
        const id = queue.shift()!;
        const parents = importers.get(id) ?? [];
        if (parents.length === 0) found = id;
        for (const parent of parents) {
          if (previous.has(parent)) continue;
          previous.set(parent, id);
          queue.push(parent);
        }
      }
      console.log(`\nWhy ${target}:`);
      for (let id: string | null | undefined = found; id; id = previous.get(id)) console.log(`  ${id}`);
    }
  }
  const json = value("--json");
  if (json) {
    await writeFile(
      json,
      JSON.stringify(
        {
          mainJs: split.app.length,
          mainHbc: hbc,
          framework: split.framework.length,
          app,
          frameworkRendered: framework,
          byPackage: Object.fromEntries(byPackage),
          modules: Object.fromEntries(modules),
        },
        null,
        2,
      ),
    );
  }
  if (args.includes("--keep")) {
    await writeFile(join(root, ".nitro", "composition-main.js"), await readFile(mainJs));
  }
} finally {
  await rm(directory, { recursive: true, force: true });
}
