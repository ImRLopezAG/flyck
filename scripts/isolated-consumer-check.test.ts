import { expect, test } from "vite-plus/test";
import { flyckDiagnostics } from "./isolated-consumer-check";

test("keeps strict diagnostics from Flyck's published declarations and drops third-party ones", () => {
  const output = [
    "node_modules/.pnpm/@flyck+style@file+x/node_modules/@flyck/style/dist/index.d.ts(106,1): error TS2304: Cannot find name 'index_d_exports'.",
    "node_modules/.pnpm/flyck@file+x/node_modules/flyck/dist/index.d.ts(3,1): error TS2749: 'X' refers to a value.",
    "node_modules/.pnpm/use-intl@4/node_modules/use-intl/dist/core.d.ts(1,1): error TS2307: Cannot find module 'x'.",
    "index.ts(1,1): error TS2307: Cannot find module '@flyck/nope'.",
  ].join("\n");
  expect(flyckDiagnostics(output)).toEqual([
    expect.stringContaining("@flyck/style/dist"),
    expect.stringContaining("/flyck/dist"),
    expect.stringContaining("index.ts(1,1)"),
  ]);
});
