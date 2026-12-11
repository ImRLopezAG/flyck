// Bundles the runtime benchmark for plain Node, with production React and the renderer stub:
//   bun bench/runtime-build.ts <tw|sx> [label] && node --expose-gc bench/out/runtime-<tw|sx>-<label>.mjs
// One bundle keeps a test runner's module proxies out of the timings.
import { writeFile } from "node:fs/promises";
import { rolldown } from "rolldown";

const front = process.argv[2] ?? "tw";
const label = process.argv[3] ?? "after";
const OUT = new URL("./out/", import.meta.url).pathname;
const entry = `${OUT}runtime-entry-${front}-${label}.ts`;
await writeFile(
  entry,
  [
    `import { writeFileSync } from "node:fs";`,
    `import * as bundle from "./${front}-${label}.mjs";`,
    `import { runRuntime, snapshot } from "../runtime";`,
    // BENCH_SNAPSHOT=1 writes what every view receives instead, to compare two builds' output.
    `if (process.env.BENCH_SNAPSHOT) writeFileSync(new URL("./snapshot-${front}-${label}.txt", import.meta.url), snapshot(bundle as never));`,
    `else await runRuntime(${JSON.stringify(front)}, bundle as never);`,
  ].join("\n"),
);
const bundle = await rolldown({
  input: entry,
  platform: "node",
  resolve: { alias: { "nitro-ui-renderer": new URL("../test/stubs/nitro-ui-renderer.ts", import.meta.url).pathname } },
  transform: { define: { "process.env.NODE_ENV": '"production"' } },
  logLevel: "silent",
});
await bundle.write({ file: `${OUT}runtime-${front}-${label}.mjs`, format: "esm" });
await bundle.close();
