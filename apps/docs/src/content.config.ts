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
      /** The npm package the page documents: its npm page, folder and changelog are linked under the title. */
      package: z.string().optional(),
      /** The source file the page documents, from the repository root; GitHub links to it instead of the package folder. */
      source: z.string().optional(),
    }),
  }),
  meta: defineCollection({ loader: metaLoader() }),
};
