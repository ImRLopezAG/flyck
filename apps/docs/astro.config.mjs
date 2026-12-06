import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";
import fumadocs from "@fumadocs/astro";

export default defineConfig({
  site: process.env.NITRO_ROUTER_DOCS_SITE_URL,
  integrations: [react(), fumadocs({ components: "./src/components/mdx.tsx" })],
  vite: { plugins: [tailwindcss()] },
});
