import { defineConfig } from "vite-plus";

export default defineConfig({
  pack: {
    tsconfig: "tsconfig.build.json",
    outExtensions: () => ({ js: ".js", dts: ".d.ts" }),
    report: false,
    entry: ["src/index.ts", "src/cli.ts"],
    root: "src",
    unbundle: false,
    format: "esm",
    platform: "node",
    target: "es2023",
    dts: true,
    sourcemap: false,
    deps: { neverBundle: true },
  },
  test: {
    include: ["src/**/*.test.ts"],
  },
});
