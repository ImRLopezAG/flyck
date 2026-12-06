import { defineConfig } from "vite-plus";

const ignored = [
  "**/dist/**",
  "**/.astro/**",
  "**/routeTree.gen.ts",
  "**/ios/**",
  "**/android/**",
  "docs/plans/**",
  "**/nitrogen/generated/**",
];

export default defineConfig({
  // Route fixtures import the published package name, which only resolves inside a generated app.
  lint: {
    ignorePatterns: [...ignored, "**/__fixtures__/*/src/**"],
    options: { typeAware: true, typeCheck: true },
  },
  // The formatter rewrites MDX into markup Astro rejects, so docs content keeps its authored layout.
  fmt: { ignorePatterns: [...ignored, "bun.lock", "apps/docs/content/**/*.mdx"], printWidth: 120 },
});
