// Build-cost and output-size benchmark for the Tailwind and StyleX front ends.
//   bun bench/build.ts <tw|sx> [warm-runs] [watch-runs]
// BENCH_SRC points at another copy of packages/style/src (such as the base commit's) to compare it;
// BENCH_LABEL names the results and the bundle written to bench/out/<front>-<label>.mjs.
// Prints one JSON line: the first (cold) build, warm full builds with fresh plugin instances, watch
// rebuilds after editing one file, per-file transform times, and output sizes.
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { rolldown, watch, type Plugin } from "rolldown";
import type { StyleSheet as Sheet } from "../src/core/css";
import type { sharedStyles as SharedStyles } from "../src/core/plugin";
import type StylexPlugin from "../src/stylex/plugin";
import type TailwindPlugin from "../src/tailwind/plugin";
import { writeFixtures } from "./fixture";

const SRC = process.env.BENCH_SRC ?? new URL("../src/", import.meta.url).pathname;
const LABEL = process.env.BENCH_LABEL ?? "after";
const SRC_INDEX = join(SRC, "index.ts");
const { StyleSheet } = (await import(join(SRC, "core/css.ts"))) as { StyleSheet: typeof Sheet };
const { sharedStyles } = (await import(join(SRC, "core/plugin.ts"))) as { sharedStyles: typeof SharedStyles };
const stylexPlugin = ((await import(join(SRC, "stylex/plugin.ts"))) as { default: typeof StylexPlugin }).default;
const tailwindPlugin = ((await import(join(SRC, "tailwind/plugin.ts"))) as { default: typeof TailwindPlugin }).default;
const OUT = new URL("./out/", import.meta.url).pathname;
const [front = "tw", warmArg = "5", watchArg = "5"] = process.argv.slice(2) as [("tw" | "sx")?, string?, string?];

const external = [
  /^nitro-ui-renderer/,
  /^react/,
  /^class-variance-authority/,
  /packages\/style\/src\//,
  /\/src\/index\.ts$/,
];
const alias: Plugin = {
  name: "bench:alias",
  resolveId: (source) => (source === "@flyck/style" ? { id: SRC_INDEX, external: true } : null),
};

interface Stats {
  transformMs: Map<string, number>;
  byPlugin: Map<string, number>;
  setupMs: number;
  modules: Map<string, string>;
}

/** Wraps every hook that compiles styles with a timer, and keeps the className transform's output. */
function instrument(plugins: Plugin[], stats: Stats): Plugin[] {
  return plugins.map((plugin) => {
    const wrapped: Plugin = { ...plugin };
    const transform = plugin.transform;
    if (transform !== undefined) {
      const handler = typeof transform === "function" ? transform : transform.handler;
      const timed = async function (this: unknown, code: string, id: string, meta: unknown) {
        const start = performance.now();
        const result = await (handler as (...args: unknown[]) => unknown).call(this, code, id, meta);
        const ms = performance.now() - start;
        if (id.includes("/src/screen")) {
          stats.transformMs.set(id, (stats.transformMs.get(id) ?? 0) + ms);
          stats.byPlugin.set(plugin.name, (stats.byPlugin.get(plugin.name) ?? 0) + ms);
          if (plugin.name === "nitro-style:class-name" && result && typeof result === "object") {
            stats.modules.set(id, (result as { code: string }).code);
          }
        }
        return result;
      };
      wrapped.transform = (
        typeof transform === "function" ? timed : { ...transform, handler: timed }
      ) as Plugin["transform"];
    }
    const buildStart = plugin.buildStart;
    if (typeof buildStart === "function") {
      wrapped.buildStart = async function (this: unknown, ...args: unknown[]) {
        const start = performance.now();
        await (buildStart as (...args: unknown[]) => unknown).apply(this, args);
        stats.setupMs += performance.now() - start;
      };
    }
    return wrapped;
  });
}

// Counts and times stylesheet rebuilds, which every set() between transforms invalidates.
const sheetBuilds = { count: 0, ms: 0 };
const proto = StyleSheet.prototype as unknown as { build: () => unknown; built: unknown };
const originalBuild = proto.build;
proto.build = function (this: { built: unknown }) {
  if (this.built !== undefined) return this.built;
  const start = performance.now();
  const result = originalBuild.call(this);
  sheetBuilds.count++;
  sheetBuilds.ms += performance.now() - start;
  return result;
};

const newStats = (): Stats => ({ transformMs: new Map(), byPlugin: new Map(), setupMs: 0, modules: new Map() });
const pluginsFor = (root: string, stats: Stats) =>
  instrument(
    front === "tw"
      ? tailwindPlugin({ root, platform: "ios", mode: "production" })
      : stylexPlugin({ root, platform: "ios", mode: "production" }),
    stats,
  );

async function fixture() {
  // Under the package, so the fixture resolves the package's own tailwindcss.
  await mkdir(join(OUT, "apps"), { recursive: true });
  const { tw, sx } = await writeFixtures(await mkdtemp(join(OUT, "apps", "app-")));
  return front === "tw" ? tw : sx;
}

async function fullBuild(minify = false) {
  const root = await fixture();
  const stats = newStats();
  const start = performance.now();
  const bundle = await rolldown({
    input: join(root, "src/App.tsx"),
    plugins: [alias, ...pluginsFor(root, stats)],
    external,
    logLevel: "silent",
  });
  const { output } = await bundle.generate({ format: "esm", minify });
  await bundle.close();
  const ms = performance.now() - start;
  return { ms, stats, code: output[0].code, root };
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
};
const summary = (values: number[]) => ({
  median: +median(values).toFixed(2),
  min: +Math.min(...values).toFixed(2),
  max: +Math.max(...values).toFixed(2),
});

/** Elements and bytes by how the className transform compiled them. */
function outputShape(modules: Map<string, string>) {
  let constants = 0;
  let descriptors = 0;
  let styled = 0;
  let spreads = 0;
  let choices = 0;
  let constantBytes = 0;
  let descriptorBytes = 0;
  for (const code of modules.values()) {
    const hoisted = new Map<string, string>();
    for (const match of code.matchAll(/^const (__nitroStyle\d+) = (.*);$/gm)) hoisted.set(match[1]!, match[2]!);
    for (const match of code.matchAll(/\{\.\.\.(__nitroStyle\d+)\}/g)) {
      constants++;
      constantBytes += hoisted.get(match[1]!)!.length;
    }
    for (const match of code.matchAll(/__s=\{(__nitroStyle\d+)\}/g)) {
      descriptors++;
      descriptorBytes += hoisted.get(match[1]!)!.length;
    }
    // A runtime choice between hoisted constants: `{...{0: a, 1: b}[i]}` or `{...(c) ? a : b}`.
    choices += code.match(/\{\.\.\.(\{\d+: __nitroStyle|\(.*?\) \? __nitroStyle)/g)?.length ?? 0;
    styled += code.match(/__NitroStyled __c=/g)?.length ?? 0;
    spreads += code.match(/__sp=\{/g)?.length ?? 0;
  }
  return { constants, choices, constantBytes, descriptors, descriptorBytes, styled, spreads };
}

// Cold: the first build in this process.
const cold = await fullBuild();
const coldSheetBuilds = { count: sheetBuilds.count, ms: +sheetBuilds.ms.toFixed(2) };
const shape = outputShape(cold.stats.modules);
const table = sharedStyles({ root: cold.root, platform: "ios" }, front).sheet.table;
const tableJson = JSON.stringify(table);
await writeFile(join(OUT, `${front}-${LABEL}.mjs`), cold.code);
const minified = await fullBuild(true);

// Warm: fresh plugin instances and a fresh app, in a process that has built before.
const warm: number[] = [];
const warmSetup: number[] = [];
const perFile: number[] = [];
const perFileByPlugin = new Map<string, number[]>();
for (let run = 0; run < Number(warmArg); run++) {
  const result = await fullBuild();
  warm.push(result.ms);
  warmSetup.push(result.stats.setupMs);
  perFile.push(...result.stats.transformMs.values());
  for (const [name, ms] of result.stats.byPlugin) {
    perFileByPlugin.set(name, [...(perFileByPlugin.get(name) ?? []), ms / result.stats.transformMs.size]);
  }
}

// Watch: change one colour in one file and time the rebuild.
const watchRoot = await fixture();
const watchStats = newStats();
const watcher = watch({
  input: join(watchRoot, "src/App.tsx"),
  plugins: [alias, ...pluginsFor(watchRoot, watchStats)],
  external,
  logLevel: "silent",
  output: { dir: join(watchRoot, "dist"), format: "esm" },
  watch: { skipWrite: true, buildDelay: 0 },
});
const ends: number[] = [];
let resolveEnd: (() => void) | undefined;
watcher.on("event", (event) => {
  if (event.code === "BUNDLE_END") {
    ends.push(event.duration);
    resolveEnd?.();
  }
  if (event.code === "ERROR") console.error(event.error);
  if ("result" in event && event.result) void event.result.close();
});
const nextEnd = () => new Promise<void>((resolve) => (resolveEnd = resolve));
await nextEnd();
const edited = join(watchRoot, "src/screen3.tsx");
const rebuilds: number[] = [];
for (let run = 0; run < Number(watchArg); run++) {
  const source = await readFile(edited, "utf8");
  const wait = nextEnd();
  const changed = performance.now();
  // A new colour each run, so the stylesheet changes too.
  const color = `#${(0x102030 + run * 0x010101).toString(16)}`;
  await writeFile(
    edited,
    front === "tw"
      ? source.replace(/bg-\[#[0-9a-f]{6}\] flex-row/, `bg-[${color}] flex-row`)
      : source.replace(/backgroundColor: "#[0-9a-f]{6}", flexDirection/, `backgroundColor: "${color}", flexDirection`),
  );
  await wait;
  rebuilds.push(performance.now() - changed);
}
await watcher.close();

console.log(
  JSON.stringify({
    front,
    label: LABEL,
    coldMs: +cold.ms.toFixed(2),
    coldSetupMs: +cold.stats.setupMs.toFixed(2),
    coldSheetBuilds,
    coldTransformTotalMs: +[...cold.stats.transformMs.values()].reduce((a, b) => a + b, 0).toFixed(2),
    warm: summary(warm),
    warmSetup: summary(warmSetup),
    perFile: summary(perFile),
    perFileByPlugin: Object.fromEntries([...perFileByPlugin].map(([name, values]) => [name, summary(values)])),
    watchRebuild: summary(rebuilds),
    watchBundleEnd: summary(ends.slice(1)),
    shape,
    table: { classes: Object.keys(table.classes).length, root: table.root.length, jsonBytes: tableJson.length },
    bundle: { bytes: cold.code.length, minifiedBytes: minified.code.length },
  }),
);
process.exit(0);
