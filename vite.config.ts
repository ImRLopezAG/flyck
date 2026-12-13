import { defineConfig } from "vite-plus";

const ignored = [
  "**/dist/**",
  "**/.astro/**",
  "**/routeTree.gen.ts",
  "**/ios/**",
  "**/android/**",
  "docs/plans/**",
  "**/nitrogen/generated/**",
  // The React Native benchmark app keeps its own npm install and RN style; see its README.
  "packages/examples/list-bench-flashlist/**",
  "packages/examples/list-bench-legendlist/**",
];

// PRs have no generated declarations. Full type-aware lint runs on main.
const typeAware = process.env.FLYCK_CHANGED_ONLY !== "1";

export default defineConfig({
  // release-checks — begin
  test: { include: ["scripts/**/*.test.ts"] },
  // release-checks — end
  // Route fixtures import the published package name, which only resolves inside a generated app.
  lint: {
    // create-flyck — begin
    // The starter's template imports packages that only resolve inside a generated app.
    ignorePatterns: [
      ...ignored,
      "**/__fixtures__/*/src/**",
      "packages/create-flyck/template/**",
      "packages/type-tests/fixtures/**",
    ],
    // create-flyck — end
    options: { typeAware, typeCheck: typeAware },
  },
  // The formatter rewrites MDX into markup Astro rejects, so docs content keeps its authored layout.
  // The starter's README holds `__APP_NAME__`, which the formatter would turn into bold text.
  fmt: {
    ignorePatterns: [...ignored, "bun.lock", "apps/docs/content/**/*.mdx", "packages/create-flyck/template/README.md"],
    printWidth: 120,
  },
});
