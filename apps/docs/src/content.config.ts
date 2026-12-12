import { defineCollection } from "astro:content";
import { z } from "astro/zod";
import { metaLoader, pageLoader } from "@fumadocs/astro/loaders";
import { pageSchema } from "fumadocs-core/source/schema";

export const collections = {
  docs: defineCollection({
    loader: pageLoader(),
    schema: pageSchema.extend({
      /** The platforms a component exists on, shown as badges under the title and in the sidebar. */
      platforms: z.array(z.enum(["ios", "android"])).optional(),
      /** The component's source file, from the repository root, linked under the title. */
      source: z.string().optional(),
      /** The npm packages linked under the title; UI pages default to `@flyck/ui`. */
      packages: z.array(z.string()).optional(),
    }),
  }),
  meta: defineCollection({ loader: metaLoader() }),
};
