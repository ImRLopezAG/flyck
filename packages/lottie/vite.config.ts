import { defineConfig } from "vite-plus";

const stub = (name: string) => new URL(`test/stubs/${name}`, import.meta.url).pathname;

export default defineConfig({
  test: {
    // The native runtime isn't available in unit tests; these stand in for it.
    alias: [
      { find: /^flyck$/, replacement: stub("flyck.ts") },
      { find: /^nitro-core$/, replacement: stub("nitro-core.ts") },
      { find: /^nitro-ui-renderer(\/hybrids)?$/, replacement: stub("nitro-ui-renderer.tsx") },
    ],
    include: ["test/**/*.test.{ts,tsx}"],
  },
});
