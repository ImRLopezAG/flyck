import { defineConfig } from "vite-plus";
export default defineConfig({
  test: { typecheck: { enabled: true, include: ["test/**/*.test-d.ts", "test/**/*.test-d.tsx"] } },
});
