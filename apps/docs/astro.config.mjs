import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";
import fumadocs from "@fumadocs/astro";
import { remarkAutoTypeTable } from "@fumadocs/satteri/remark-auto-type-table";
import { remarkInclude } from "@fumadocs/satteri/remark-include";
import { rehypeCodeDefaultOptions } from "fumadocs-core/mdx-plugins";
import { transformerTwoslash } from "fumadocs-twoslash";
import { createFileSystemTypesCache } from "fumadocs-twoslash/cache-fs";
import { createFileSystemGeneratorCache, createGenerator } from "fumadocs-typescript";
import { twoslashCacheKey, twoslashOptions } from "./twoslash.config.mjs";

// `ts twoslash` / `tsx twoslash` code blocks type-check against the workspace's source, so hover
// types need no build.
const twoslash = transformerTwoslash({
  // The cache is keyed by code alone, so its folder is keyed by the options.
  typesCache: createFileSystemTypesCache({ dir: `node_modules/.cache/twoslash/${twoslashCacheKey}` }),
  twoslashOptions,
});

// `<auto-type-table path name />` in MDX becomes a static TypeTable at build time.
// It reads types from the workspace packages' sources through the same path mapping as Twoslash,
// so the docs build needs no package build (Vercel builds only this app).
const typeTableConfig = "node_modules/.cache/flyck-type-table/tsconfig.json";
mkdirSync(dirname(typeTableConfig), { recursive: true });
writeFileSync(
  typeTableConfig,
  JSON.stringify({ compilerOptions: { ...twoslashOptions.compilerOptions, jsx: "react-jsx" } }, null, 2),
);
const generator = createGenerator({
  tsconfigPath: typeTableConfig,
  cache: createFileSystemGeneratorCache(`node_modules/.cache/fumadocs-typescript/${twoslashCacheKey}`),
});

export default defineConfig({
  site: process.env.FLYCK_DOCS_SITE_URL || "https://flyck-ashen.vercel.app",
  integrations: [
    react(),
    fumadocs({
      components: "./src/components/mdx.tsx",
      // `Copy page` and the LLM routes serve each page as Markdown.
      includeProcessedMarkdown: true,
      rehypeCodeOptions: {
        transformers: [...(rehypeCodeDefaultOptions.transformers ?? []), twoslash],
      },
      remarkNpmOptions: {
        persist: { id: "package-manager" },
        packageManagers: [
          {
            name: "bun",
            command: (cmd) =>
              cmd
                .replace(/^npx /gm, "bunx ")
                .replace(/^npm (?:i|install) /gm, "bun add ")
                .replace(/^npm (create|run) /gm, "bun $1 "),
          },
          {
            name: "pnpm",
            command: (cmd) =>
              cmd
                .replace(/^npx /gm, "pnpm dlx ")
                .replace(/^npm (?:i|install) /gm, "pnpm add ")
                .replace(/^npm (create|run) /gm, "pnpm $1 "),
          },
          { name: "npm", command: (cmd) => cmd },
          {
            name: "yarn",
            command: (cmd) =>
              cmd
                .replace(/^npx /gm, "yarn dlx ")
                .replace(/^npm (?:i|install) /gm, "yarn add ")
                .replace(/^npm (create|run) /gm, "yarn $1 "),
          },
        ],
      },
      // `<include>` runs first, so the code blocks it pulls in get the package-manager tabs too.
      mdastPlugins: (plugins) => [remarkInclude(), ...plugins, remarkAutoTypeTable({ generator })],
    }),
  ],
  // Pages that moved when the docs split into sections.
  redirects: {
    "/docs/features/ui": "/docs/ui",
    "/docs/features/list": "/docs/ui/list",
    "/docs/features/toast": "/docs/ui/toast",
    "/docs/guides/cli": "/docs/cli",
  },
  vite: { plugins: [tailwindcss()] },
});
