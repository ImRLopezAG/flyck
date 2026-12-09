import { defineConfig } from "vite-plus";

export default defineConfig({
  test: {
    // The specs' generated bindings require nitro-core, which needs the native runtime.
    alias: { "nitro-core": new URL("test/stubs/nitro-core.ts", import.meta.url).pathname },
    include: ["test/**/*.test.ts", "plugin/**/*.test.ts"],
  },
});
