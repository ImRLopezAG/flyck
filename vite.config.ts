import { defineConfig } from "vite-plus";

const ignored = ["**/dist/**", "**/.astro/**", "**/routeTree.gen.ts", "**/ios/**", "**/android/**", "docs/plans/**"];

export default defineConfig({
  // Route fixtures import the published package name, which only resolves inside a generated app.
  lint: {
    ignorePatterns: [...ignored, "**/__fixtures__/basic/src/routes/**"],
    options: { typeAware: true, typeCheck: true },
  },
  fmt: { ignorePatterns: [...ignored, "bun.lock"], printWidth: 120 },
});
