import { defineConfig } from "vite-plus";

const ignored = ["**/dist/**", "**/.astro/**", "**/routeTree.gen.ts", "**/ios/**", "**/android/**", "docs/plans/**"];

export default defineConfig({
  lint: { ignorePatterns: ignored, options: { typeAware: true, typeCheck: true } },
  fmt: { ignorePatterns: [...ignored, "bun.lock"], printWidth: 120 },
});
