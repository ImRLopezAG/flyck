import { createRequire } from "node:module";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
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

const packages = fileURLToPath(new URL("../../packages/", import.meta.url));
// The docs app doesn't depend on Nitro UI; snippets resolve it where flyck does.
const nitroRenderer = dirname(createRequire(`${packages}flyck/package.json`).resolve("nitro-ui-renderer/package.json"));

// `ts twoslash` / `tsx twoslash` code blocks type-check against the workspace's source, so hover
// types need no build.
const twoslash = transformerTwoslash({
  typesCache: createFileSystemTypesCache({ dir: "node_modules/.cache/twoslash" }),
  twoslashOptions: {
    // Snippets are fragments: a file route's path is only typed once a generated route tree
    // registers it, so compiler errors don't fail the build. Hover types still resolve.
    handbookOptions: { noErrors: true },
    compilerOptions: {
      jsx: "react-jsx",
      moduleResolution: "bundler",
      module: "esnext",
      target: "esnext",
      strict: true,
      skipLibCheck: true,
      paths: {
        flyck: [`${packages}flyck/src/index.ts`],
        "flyck/*": [`${packages}flyck/src/*/index.ts`, `${packages}flyck/src/*.ts`],
        "@flyck/ui": [`${packages}ui/src/index.ts`],
        "@flyck/ui/ios": [`${packages}ui/src/ios/index.ts`],
        "@flyck/ui/android": [`${packages}ui/src/android/index.ts`],
        "nitro-ui-renderer": [nitroRenderer],
      },
    },
  },
});

// `<auto-type-table path name />` in MDX becomes a static TypeTable at build time.
const generator = createGenerator({
  cache: createFileSystemGeneratorCache("node_modules/.cache/fumadocs-typescript"),
});

export default defineConfig({
  site: process.env.FLYCK_DOCS_SITE_URL,
  integrations: [
    react(),
    fumadocs({
      components: "./src/components/mdx.tsx",
      // `Copy page` and the `.mdx` routes serve each page as Markdown.
      includeProcessedMarkdown: true,
      rehypeCodeOptions: {
        transformers: [...(rehypeCodeDefaultOptions.transformers ?? []), twoslash],
      },
      remarkNpmOptions: {
        persist: { id: "package-manager" },
        packageManagers: [
          {
            name: "bun",
            command: (cmd) => cmd.replace(/^npx /gm, "bunx ").replace(/^npm (?:i|install) /gm, "bun add "),
          },
          {
            name: "pnpm",
            command: (cmd) => cmd.replace(/^npx /gm, "pnpm dlx ").replace(/^npm (?:i|install) /gm, "pnpm add "),
          },
          { name: "npm", command: (cmd) => cmd },
          {
            name: "yarn",
            command: (cmd) => cmd.replace(/^npx /gm, "yarn dlx ").replace(/^npm (?:i|install) /gm, "yarn add "),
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
