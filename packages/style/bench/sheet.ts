// Stylesheet rebuild cost as StyleX adds its rules file by file: each file's set() invalidates the
// table, and the next warningsFor()/table read rebuilds it.
//   bun bench/sheet.ts [files] [rules-per-file]      (BENCH_SRC compares another copy of src)
import { join } from "node:path";
import type { StyleSheet as Sheet } from "../src/core/css";

const SRC = process.env.BENCH_SRC ?? new URL("../src/", import.meta.url).pathname;
const { StyleSheet } = (await import(join(SRC, "core/css.ts"))) as { StyleSheet: typeof Sheet };
const files = Number(process.argv[2] ?? 20);
const perFile = Number(process.argv[3] ?? 12);

const rule = (i: number) => {
  const hash = `x${i.toString(36)}`;
  switch (i % 4) {
    case 0:
      return [hash, `.${hash}{padding:${(i % 16) * 4}px}`, 1000] as const;
    case 1:
      return [hash, `.${hash}{background-color:#${(i * 2654435761).toString(16).slice(-6)}}`, 3000] as const;
    case 2:
      return [
        hash,
        `@media (prefers-color-scheme: dark){.${hash}.${hash}{color:#${(i * 40503).toString(16).padStart(6, "0").slice(-6)}}}`,
        3200,
      ] as const;
    default:
      return [hash, `.${hash}:active{opacity:.${(i % 9) + 1}}`, 3170] as const;
  }
};

const times: number[] = [];
for (let round = 0; round < 7; round++) {
  const sheet = new StyleSheet({ platform: "ios" });
  const start = performance.now();
  for (let file = 0; file < files; file++) {
    for (let r = 0; r < perFile; r++) {
      const [hash, css, order] = rule(file * perFile + r);
      sheet.set(`stylex:${hash}`, css, { order, tag: "stylex" });
    }
    for (let r = 0; r < perFile; r++) sheet.warningsFor(rule(file * perFile + r)[0]);
    void sheet.table;
  }
  times.push(performance.now() - start);
}
times.sort((a, b) => a - b);
console.log(
  JSON.stringify({
    label: process.env.BENCH_LABEL ?? "after",
    files,
    perFile,
    medianMs: +times[3]!.toFixed(1),
    minMs: +times[0]!.toFixed(1),
    maxMs: +times[6]!.toFixed(1),
  }),
);
